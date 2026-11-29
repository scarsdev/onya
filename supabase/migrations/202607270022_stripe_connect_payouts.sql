-- Stripe Connect recipient onboarding and delayed carrier transfer execution.
--
-- ONYA is the merchant of record. Carriers receive separate transfers only
-- after a completed delivery passes dispute, hold, account and payout checks.

alter table public.carrier_payout_accounts
add column livemode boolean not null default false,
add column last_synced_at timestamptz;

create table public.payout_transfer_attempts (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null unique
    references public.protected_payments (id) on delete cascade,
  carrier_id uuid not null references public.profiles (id),
  provider_account_reference text not null,
  provider_payment_reference text not null,
  provider_charge_reference text,
  provider_transfer_reference text unique,
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'aud' check (currency = 'aud'),
  state text not null default 'pending'
    check (state in ('pending', 'succeeded', 'failed')),
  idempotency_key uuid not null unique default gen_random_uuid(),
  requested_by uuid not null references public.profiles (id),
  release_note text not null
    check (char_length(trim(release_note)) between 5 and 1000),
  provider_error_code text,
  provider_error_message text,
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create trigger payout_transfer_attempts_set_updated_at
before update on public.payout_transfer_attempts
for each row execute function public.set_updated_at();

create index payout_transfer_attempts_carrier_requested_idx
  on public.payout_transfer_attempts (carrier_id, requested_at desc);

alter table public.payout_transfer_attempts enable row level security;
grant select on public.payout_transfer_attempts to authenticated;
revoke insert, update, delete on public.payout_transfer_attempts from authenticated;

create policy payout_transfer_attempts_select_admin
  on public.payout_transfer_attempts for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy payout_transfer_attempts_select_own
  on public.payout_transfer_attempts for select
  to authenticated
  using (carrier_id = (select auth.uid()));

create or replace function public.prepare_stripe_connect_account()
returns table (
  carrier_id uuid,
  contact_email text,
  display_name text,
  provider_account_reference text,
  onboarding_state text,
  payouts_enabled boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1
      from public.user_roles role
     where role.user_id = current_user_id
       and role.role = 'carrier'
  ) then
    raise exception 'Carrier role required';
  end if;

  if not public.is_account_active(current_user_id) then
    raise exception 'Carrier account is currently restricted';
  end if;

  return query
  select
    current_user_id,
    auth_user.email::text,
    profile.full_name,
    case
      when payout_account.provider = 'stripe'
        then payout_account.provider_account_reference
      else null
    end,
    case
      when payout_account.provider = 'stripe'
        then payout_account.onboarding_state
      else 'pending'
    end,
    case
      when payout_account.provider = 'stripe'
        then payout_account.payouts_enabled
      else false
    end
  from auth.users auth_user
  join public.profiles profile on profile.id = auth_user.id
  left join public.carrier_payout_accounts payout_account
    on payout_account.carrier_id = auth_user.id
  where auth_user.id = current_user_id;
end;
$$;

revoke all on function public.prepare_stripe_connect_account() from public;
grant execute on function public.prepare_stripe_connect_account()
  to authenticated;

create or replace function public.save_stripe_connect_account(
  p_provider_account_reference text,
  p_onboarding_state text,
  p_payouts_enabled boolean,
  p_requirements_due text[],
  p_livemode boolean
)
returns public.carrier_payout_accounts
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  payout_account public.carrier_payout_accounts;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1
      from public.user_roles role
     where role.user_id = current_user_id
       and role.role = 'carrier'
  ) then
    raise exception 'Carrier role required';
  end if;

  if p_provider_account_reference !~ '^acct_[A-Za-z0-9]+$' then
    raise exception 'Invalid Stripe connected account reference';
  end if;

  if p_onboarding_state not in ('pending', 'enabled', 'restricted') then
    raise exception 'Invalid Stripe onboarding state';
  end if;

  if p_livemode then
    raise exception 'Live Stripe accounts are not enabled for this MVP';
  end if;

  insert into public.carrier_payout_accounts (
    carrier_id,
    provider,
    provider_account_reference,
    onboarding_state,
    payouts_enabled,
    requirements_due,
    livemode,
    last_synced_at
  ) values (
    current_user_id,
    'stripe',
    p_provider_account_reference,
    p_onboarding_state,
    p_payouts_enabled,
    coalesce(p_requirements_due, '{}'),
    false,
    now()
  )
  on conflict (carrier_id) do update
  set provider = 'stripe',
      provider_account_reference = excluded.provider_account_reference,
      onboarding_state = excluded.onboarding_state,
      payouts_enabled = excluded.payouts_enabled,
      requirements_due = excluded.requirements_due,
      livemode = excluded.livemode,
      last_synced_at = excluded.last_synced_at
  where carrier_payout_accounts.provider <> 'stripe'
     or carrier_payout_accounts.provider_account_reference =
        excluded.provider_account_reference
  returning * into payout_account;

  if payout_account.carrier_id is null then
    raise exception 'A different Stripe account is already linked';
  end if;

  return payout_account;
end;
$$;

revoke all on function public.save_stripe_connect_account(
  text, text, boolean, text[], boolean
) from public;
grant execute on function public.save_stripe_connect_account(
  text, text, boolean, text[], boolean
) to authenticated;

create or replace function public.prepare_stripe_payout_transfer(
  p_payment_id uuid,
  p_note text
)
returns table (
  attempt_id uuid,
  payment_id uuid,
  request_id uuid,
  carrier_id uuid,
  amount_cents integer,
  currency text,
  provider_account_reference text,
  provider_payment_reference text,
  attempt_state text,
  idempotency_key uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_administrator_id uuid := (select auth.uid());
  payment public.protected_payments;
  request_state public.delivery_state;
  assigned_carrier_id uuid;
  payout_account public.carrier_payout_accounts;
  transfer_attempt public.payout_transfer_attempts;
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

  if payment.provider <> 'stripe' then
    raise exception 'Stripe payout requires a Stripe protected payment';
  end if;

  if payment.state = 'released' then
    select *
    into transfer_attempt
    from public.payout_transfer_attempts attempt
    where attempt.payment_id = payment.id;

    if transfer_attempt.state = 'succeeded' then
      return query
      select
        transfer_attempt.id,
        payment.id,
        payment.request_id,
        transfer_attempt.carrier_id,
        transfer_attempt.amount_cents,
        transfer_attempt.currency,
        transfer_attempt.provider_account_reference,
        transfer_attempt.provider_payment_reference,
        transfer_attempt.state,
        transfer_attempt.idempotency_key;
      return;
    end if;
  end if;

  if payment.state <> 'authorised' then
    raise exception 'Only authorised payments can be released';
  end if;

  select request.state, assignment.carrier_id
  into request_state, assigned_carrier_id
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

  if not public.is_account_active(assigned_carrier_id) then
    raise exception 'Carrier account is currently restricted';
  end if;

  select *
  into payout_account
  from public.carrier_payout_accounts account
  where account.carrier_id = assigned_carrier_id
  for update;

  if payout_account.carrier_id is null
     or payout_account.provider <> 'stripe'
     or payout_account.onboarding_state <> 'enabled'
     or not payout_account.payouts_enabled
     or payout_account.livemode then
    raise exception 'Carrier Stripe payout account is not ready in test mode';
  end if;

  insert into public.payout_transfer_attempts (
    payment_id,
    carrier_id,
    provider_account_reference,
    provider_payment_reference,
    amount_cents,
    requested_by,
    release_note
  ) values (
    payment.id,
    assigned_carrier_id,
    payout_account.provider_account_reference,
    payment.provider_reference,
    payment.carrier_earning_cents,
    current_administrator_id,
    trim(p_note)
  )
  on conflict on constraint payout_transfer_attempts_payment_id_key do update
  set state = case
        when payout_transfer_attempts.state = 'succeeded'
          then payout_transfer_attempts.state
        else 'pending'
      end,
      requested_by = excluded.requested_by,
      release_note = excluded.release_note,
      provider_error_code = null,
      provider_error_message = null,
      requested_at = case
        when payout_transfer_attempts.state = 'succeeded'
          then payout_transfer_attempts.requested_at
        else now()
      end
  returning * into transfer_attempt;

  return query
  select
    transfer_attempt.id,
    payment.id,
    payment.request_id,
    transfer_attempt.carrier_id,
    transfer_attempt.amount_cents,
    transfer_attempt.currency,
    transfer_attempt.provider_account_reference,
    transfer_attempt.provider_payment_reference,
    transfer_attempt.state,
    transfer_attempt.idempotency_key;
end;
$$;

revoke all on function public.prepare_stripe_payout_transfer(uuid, text)
  from public;
grant execute on function public.prepare_stripe_payout_transfer(uuid, text)
  to authenticated;

create or replace function public.fail_stripe_payout_transfer(
  p_attempt_id uuid,
  p_error_code text,
  p_error_message text
)
returns public.payout_transfer_attempts
language plpgsql
security definer
set search_path = ''
as $$
declare
  transfer_attempt public.payout_transfer_attempts;
begin
  if (select auth.role()) <> 'service_role' then
    raise exception 'Service role required';
  end if;

  update public.payout_transfer_attempts
  set state = 'failed',
      provider_error_code = left(nullif(trim(p_error_code), ''), 100),
      provider_error_message = left(
        coalesce(nullif(trim(p_error_message), ''), 'Stripe transfer failed'),
        500
      )
  where id = p_attempt_id
    and state <> 'succeeded'
  returning * into transfer_attempt;

  if transfer_attempt.id is null then
    select *
    into transfer_attempt
    from public.payout_transfer_attempts
    where id = p_attempt_id;
  end if;

  if transfer_attempt.id is null then
    raise exception 'Payout transfer attempt was not found';
  end if;

  if transfer_attempt.state = 'failed' then
    insert into public.settlement_events (
      payment_id,
      event_type,
      amount_cents,
      actor_id,
      provider_reference,
      note,
      metadata
    )
    select
      transfer_attempt.payment_id,
      'provider_failed',
      transfer_attempt.amount_cents,
      transfer_attempt.requested_by,
      transfer_attempt.provider_payment_reference,
      'Stripe carrier transfer failed.',
      jsonb_build_object(
        'attempt_id', transfer_attempt.id,
        'error_code', transfer_attempt.provider_error_code,
        'error_message', transfer_attempt.provider_error_message
      )
    where not exists (
      select 1
      from public.settlement_events event
      where event.payment_id = transfer_attempt.payment_id
        and event.event_type = 'provider_failed'
        and event.metadata ->> 'attempt_id' = transfer_attempt.id::text
    );
  end if;

  return transfer_attempt;
end;
$$;

revoke all on function public.fail_stripe_payout_transfer(uuid, text, text)
  from public;
grant execute on function public.fail_stripe_payout_transfer(uuid, text, text)
  to service_role;

create or replace function public.finalise_stripe_payout_transfer(
  p_attempt_id uuid,
  p_provider_transfer_reference text,
  p_provider_charge_reference text
)
returns public.protected_payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  transfer_attempt public.payout_transfer_attempts;
  payment public.protected_payments;
begin
  if (select auth.role()) <> 'service_role' then
    raise exception 'Service role required';
  end if;

  if p_provider_transfer_reference !~ '^tr_[A-Za-z0-9]+$'
     or p_provider_charge_reference !~ '^ch_[A-Za-z0-9]+$' then
    raise exception 'Invalid Stripe transfer confirmation';
  end if;

  select *
  into transfer_attempt
  from public.payout_transfer_attempts
  where id = p_attempt_id
  for update;

  if transfer_attempt.id is null then
    raise exception 'Payout transfer attempt was not found';
  end if;

  select *
  into payment
  from public.protected_payments
  where id = transfer_attempt.payment_id
  for update;

  if transfer_attempt.state = 'succeeded' then
    if transfer_attempt.provider_transfer_reference <>
       p_provider_transfer_reference then
      raise exception 'Payout was already confirmed with another transfer';
    end if;
    return payment;
  end if;

  if transfer_attempt.state <> 'pending'
     or payment.state <> 'authorised'
     or payment.provider <> 'stripe'
     or payment.carrier_earning_cents <> transfer_attempt.amount_cents then
    raise exception 'Stripe payout transfer is no longer releasable';
  end if;

  update public.payout_transfer_attempts
  set state = 'succeeded',
      provider_transfer_reference = p_provider_transfer_reference,
      provider_charge_reference = p_provider_charge_reference,
      provider_error_code = null,
      provider_error_message = null,
      completed_at = now()
  where id = transfer_attempt.id;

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
    transfer_attempt.requested_by,
    p_provider_transfer_reference,
    transfer_attempt.release_note,
    jsonb_build_object(
      'attempt_id', transfer_attempt.id,
      'carrier_id', transfer_attempt.carrier_id,
      'payout_account_reference',
        transfer_attempt.provider_account_reference,
      'payment_intent_reference',
        transfer_attempt.provider_payment_reference,
      'source_charge_reference', p_provider_charge_reference
    )
  );

  insert into public.notifications (
    user_id,
    request_id,
    notification_type,
    title,
    body
  ) values (
    transfer_attempt.carrier_id,
    payment.request_id,
    'payment_update',
    'Payout released',
    'Your ONYA carrier payout was transferred through Stripe test mode.'
  );

  return payment;
end;
$$;

revoke all on function public.finalise_stripe_payout_transfer(
  uuid, text, text
) from public;
grant execute on function public.finalise_stripe_payout_transfer(
  uuid, text, text
) to service_role;
