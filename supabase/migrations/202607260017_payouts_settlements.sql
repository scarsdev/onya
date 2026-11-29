-- Marketplace settlement operations.
-- `protected_payments` remains the source of truth for customer funds. These
-- tables add carrier payout readiness, reversible operations holds and an
-- immutable settlement event trail. Stripe execution remains an adapter
-- boundary; only the development provider can be released by the local RPC.

create table public.carrier_payout_accounts (
  carrier_id uuid primary key references public.profiles (id) on delete cascade,
  provider text not null default 'development'
    check (provider in ('development', 'stripe')),
  provider_account_reference text not null unique,
  onboarding_state text not null default 'pending'
    check (onboarding_state in ('pending', 'enabled', 'restricted')),
  payouts_enabled boolean not null default false,
  requirements_due text[] not null default '{}',
  next_payout_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (onboarding_state = 'enabled' and payouts_enabled)
    or onboarding_state <> 'enabled'
  )
);

create trigger carrier_payout_accounts_set_updated_at
before update on public.carrier_payout_accounts
for each row execute function public.set_updated_at();

create table public.payout_holds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.protected_payments (id) on delete cascade,
  reason_code text not null
    check (
      reason_code in (
        'dispute',
        'carrier_verification',
        'provider_exception',
        'account_review',
        'payment_review',
        'other'
      )
    ),
  note text not null check (char_length(trim(note)) between 5 and 1000),
  held_by uuid not null references public.profiles (id),
  held_at timestamptz not null default now(),
  released_by uuid references public.profiles (id),
  released_at timestamptz,
  release_note text check (
    release_note is null or char_length(trim(release_note)) between 5 and 1000
  ),
  check (
    (released_at is null and released_by is null and release_note is null)
    or (
      released_at is not null
      and released_by is not null
      and release_note is not null
    )
  )
);

create unique index payout_holds_one_active_idx
  on public.payout_holds (payment_id)
  where released_at is null;
create index payout_holds_payment_created_idx
  on public.payout_holds (payment_id, held_at desc);

create table public.settlement_events (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.protected_payments (id) on delete cascade,
  event_type text not null
    check (
      event_type in (
        'payment_authorised',
        'payout_ready',
        'hold_placed',
        'hold_released',
        'payout_released',
        'refund_issued',
        'partial_refund_issued',
        'provider_failed'
      )
    ),
  amount_cents integer not null default 0 check (amount_cents >= 0),
  actor_id uuid references public.profiles (id),
  provider_reference text,
  note text not null check (char_length(trim(note)) between 3 and 1000),
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index settlement_events_payment_created_idx
  on public.settlement_events (payment_id, created_at desc);
create index settlement_events_created_idx
  on public.settlement_events (created_at desc);

alter table public.carrier_payout_accounts enable row level security;
alter table public.payout_holds enable row level security;
alter table public.settlement_events enable row level security;

grant select on public.carrier_payout_accounts to authenticated;
grant select on public.payout_holds to authenticated;
grant select on public.settlement_events to authenticated;
revoke insert, update, delete on public.carrier_payout_accounts from authenticated;
revoke insert, update, delete on public.payout_holds from authenticated;
revoke insert, update, delete on public.settlement_events from authenticated;

create policy carrier_payout_accounts_select_admin
  on public.carrier_payout_accounts for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy carrier_payout_accounts_select_own
  on public.carrier_payout_accounts for select
  to authenticated
  using (carrier_id = (select auth.uid()));

create policy payout_holds_select_admin
  on public.payout_holds for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy settlement_events_select_admin
  on public.settlement_events for select
  to authenticated
  using ((select public.is_current_user_admin()));

create or replace function public.place_payout_hold(
  p_payment_id uuid,
  p_reason_code text,
  p_note text
)
returns public.payout_holds
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_administrator_id uuid := (select auth.uid());
  payment public.protected_payments;
  new_hold public.payout_holds;
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator role required';
  end if;

  if p_reason_code not in (
    'dispute',
    'carrier_verification',
    'provider_exception',
    'account_review',
    'payment_review',
    'other'
  ) then
    raise exception 'Invalid payout hold reason';
  end if;

  if nullif(trim(p_note), '') is null
     or char_length(trim(p_note)) < 5
     or char_length(p_note) > 1000 then
    raise exception 'A payout hold note between 5 and 1000 characters is required';
  end if;

  select *
  into payment
  from public.protected_payments
  where id = p_payment_id
  for update;

  if payment.id is null then
    raise exception 'Protected payment was not found';
  end if;

  if payment.state <> 'authorised' then
    raise exception 'Only authorised payments can be placed on hold';
  end if;

  if exists (
    select 1
    from public.payout_holds payout_hold
    where payout_hold.payment_id = p_payment_id
      and payout_hold.released_at is null
  ) then
    raise exception 'Payment already has an active payout hold';
  end if;

  insert into public.payout_holds (
    payment_id,
    reason_code,
    note,
    held_by
  ) values (
    p_payment_id,
    p_reason_code,
    trim(p_note),
    current_administrator_id
  )
  returning * into new_hold;

  insert into public.settlement_events (
    payment_id,
    event_type,
    actor_id,
    provider_reference,
    note,
    metadata
  ) values (
    p_payment_id,
    'hold_placed',
    current_administrator_id,
    payment.provider_reference,
    trim(p_note),
    jsonb_build_object('reason_code', p_reason_code)
  );

  return new_hold;
end;
$$;

revoke all on function public.place_payout_hold(uuid, text, text) from public;
grant execute on function public.place_payout_hold(uuid, text, text)
  to authenticated;

create or replace function public.clear_payout_hold(
  p_hold_id uuid,
  p_note text
)
returns public.payout_holds
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_administrator_id uuid := (select auth.uid());
  payout_hold public.payout_holds;
  payment public.protected_payments;
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator role required';
  end if;

  if nullif(trim(p_note), '') is null
     or char_length(trim(p_note)) < 5
     or char_length(p_note) > 1000 then
    raise exception 'A hold release note between 5 and 1000 characters is required';
  end if;

  select *
  into payout_hold
  from public.payout_holds
  where id = p_hold_id
    and released_at is null
  for update;

  if payout_hold.id is null then
    raise exception 'Active payout hold was not found';
  end if;

  update public.payout_holds
  set released_by = current_administrator_id,
      released_at = now(),
      release_note = trim(p_note)
  where id = payout_hold.id
  returning * into payout_hold;

  select *
  into payment
  from public.protected_payments
  where id = payout_hold.payment_id;

  insert into public.settlement_events (
    payment_id,
    event_type,
    actor_id,
    provider_reference,
    note,
    metadata
  ) values (
    payout_hold.payment_id,
    'hold_released',
    current_administrator_id,
    payment.provider_reference,
    trim(p_note),
    jsonb_build_object('hold_id', payout_hold.id)
  );

  return payout_hold;
end;
$$;

revoke all on function public.clear_payout_hold(uuid, text) from public;
grant execute on function public.clear_payout_hold(uuid, text)
  to authenticated;

create or replace function public.release_carrier_payout(
  p_payment_id uuid,
  p_note text
)
returns public.protected_payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_administrator_id uuid := (select auth.uid());
  payment public.protected_payments;
  request_state public.delivery_state;
  payout_carrier_id uuid;
  payout_account public.carrier_payout_accounts;
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator role required';
  end if;

  if nullif(trim(p_note), '') is null
     or char_length(trim(p_note)) < 5
     or char_length(p_note) > 1000 then
    raise exception 'A payout release note between 5 and 1000 characters is required';
  end if;

  select *
  into payment
  from public.protected_payments
  where id = p_payment_id
  for update;

  if payment.id is null then
    raise exception 'Protected payment was not found';
  end if;

  if payment.state <> 'authorised' then
    raise exception 'Only authorised payments can be released';
  end if;

  if payment.provider <> 'development' then
    raise exception 'Provider release requires Stripe adapter confirmation';
  end if;

  select request.state, assignment.carrier_id
  into request_state, payout_carrier_id
  from public.delivery_requests request
  join public.delivery_assignments assignment
    on assignment.request_id = request.id
  where request.id = payment.request_id
  for update of request;

  if request_state <> 'completed' then
    raise exception 'Carrier payout requires a completed delivery';
  end if;

  if exists (
    select 1
    from public.dispute_cases dispute
    where dispute.request_id = payment.request_id
      and dispute.status <> 'resolved'
  ) then
    raise exception 'Carrier payout is blocked by an unresolved dispute';
  end if;

  if exists (
    select 1
    from public.payout_holds payout_hold
    where payout_hold.payment_id = payment.id
      and payout_hold.released_at is null
  ) then
    raise exception 'Carrier payout is blocked by an active hold';
  end if;

  if not public.is_account_active(payout_carrier_id) then
    raise exception 'Carrier account is currently restricted';
  end if;

  select *
  into payout_account
  from public.carrier_payout_accounts account
  where account.carrier_id = payout_carrier_id;

  if payout_account.carrier_id is null
     or payout_account.onboarding_state <> 'enabled'
     or not payout_account.payouts_enabled then
    raise exception 'Carrier payout account is not ready';
  end if;

  update public.protected_payments
  set state = 'released',
      carrier_paid_cents = carrier_earning_cents,
      released_at = now()
  where id = payment.id
  returning * into payment;

  insert into public.settlement_events (
    payment_id,
    event_type,
    amount_cents,
    actor_id,
    provider_reference,
    note,
    metadata
  ) values (
    payment.id,
    'payout_released',
    payment.carrier_paid_cents,
    current_administrator_id,
    payment.provider_reference,
    trim(p_note),
    jsonb_build_object(
      'carrier_id', payout_carrier_id,
      'payout_account_reference', payout_account.provider_account_reference
    )
  );

  insert into public.notifications (
    user_id,
    request_id,
    notification_type,
    title,
    body
  ) values (
    payout_carrier_id,
    payment.request_id,
    'payment_update',
    'Payout released',
    'Your ONYA carrier payout has been released.'
  );

  return payment;
end;
$$;

revoke all on function public.release_carrier_payout(uuid, text) from public;
grant execute on function public.release_carrier_payout(uuid, text)
  to authenticated;
