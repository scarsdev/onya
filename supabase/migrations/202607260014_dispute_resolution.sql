-- Evidence-backed dispute resolution and development payment allocation.
-- Provider-backed refunds/payouts remain an adapter boundary; these columns
-- are the authoritative local MVP ledger.

alter table public.protected_payments
  drop constraint protected_payments_state_check;

alter table public.protected_payments
  add constraint protected_payments_state_check
  check (state in ('authorised', 'released', 'refunded', 'partially_refunded'));

alter table public.protected_payments
  add column customer_refund_cents integer not null default 0
    check (customer_refund_cents >= 0),
  add column carrier_paid_cents integer not null default 0
    check (carrier_paid_cents >= 0);

update public.protected_payments
set carrier_paid_cents = carrier_earning_cents
where state = 'released';

alter table public.protected_payments
  add constraint protected_payment_resolution_allocation_valid
  check (customer_refund_cents + carrier_paid_cents <= amount_cents);

create table public.dispute_cases (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.delivery_requests (id) on delete cascade,
  opened_by uuid references public.profiles (id),
  status text not null default 'open'
    check (status in ('open', 'in_review', 'resolved')),
  priority text not null default 'normal'
    check (priority in ('normal', 'high', 'urgent')),
  reason_code text not null
    check (
      reason_code in (
        'late_delivery',
        'item_condition',
        'missing_items',
        'temperature_breach',
        'delivery_not_received',
        'other'
      )
    ),
  summary text not null check (char_length(trim(summary)) between 10 and 1000),
  customer_statement text check (
    customer_statement is null or char_length(customer_statement) <= 2000
  ),
  carrier_statement text check (
    carrier_statement is null or char_length(carrier_statement) <= 2000
  ),
  resolution_type text
    check (
      resolution_type is null
      or resolution_type in (
        'full_refund',
        'partial_refund',
        'carrier_payout',
        'dismissed'
      )
    ),
  resolution_note text check (
    resolution_note is null or char_length(resolution_note) <= 2000
  ),
  customer_refund_cents integer not null default 0
    check (customer_refund_cents >= 0),
  carrier_payout_cents integer not null default 0
    check (carrier_payout_cents >= 0),
  resolved_by uuid references public.profiles (id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint resolved_dispute_has_decision check (
    (
      status = 'resolved'
      and resolution_type is not null
      and resolved_by is not null
      and resolved_at is not null
    )
    or (
      status <> 'resolved'
      and resolution_type is null
      and resolved_by is null
      and resolved_at is null
    )
  )
);

create trigger dispute_cases_set_updated_at
before update on public.dispute_cases
for each row execute function public.set_updated_at();

create index dispute_cases_status_priority_created_idx
  on public.dispute_cases (status, priority, created_at desc);

create table public.dispute_case_events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.dispute_cases (id) on delete cascade,
  actor_id uuid references public.profiles (id),
  event_type text not null
    check (
      event_type in (
        'case_opened',
        'internal_note',
        'customer_contacted',
        'carrier_contacted',
        'case_resolved'
      )
    ),
  note text not null check (char_length(trim(note)) between 1 and 2000),
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index dispute_case_events_case_created_idx
  on public.dispute_case_events (case_id, created_at desc);

alter table public.dispute_cases enable row level security;
alter table public.dispute_case_events enable row level security;

grant select on public.dispute_cases, public.dispute_case_events to authenticated;
revoke insert, update, delete on public.dispute_cases, public.dispute_case_events
  from authenticated;

create policy dispute_cases_select_admin
  on public.dispute_cases for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy dispute_cases_select_participant
  on public.dispute_cases for select
  to authenticated
  using (public.is_current_user_delivery_participant(request_id));

create policy dispute_case_events_select_admin
  on public.dispute_case_events for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy dispute_case_events_select_participant
  on public.dispute_case_events for select
  to authenticated
  using (
    exists (
      select 1
      from public.dispute_cases dispute
      where dispute.id = dispute_case_events.case_id
        and public.is_current_user_delivery_participant(dispute.request_id)
    )
  );

create or replace function public.record_dispute_case_event(
  p_case_id uuid,
  p_event_type text,
  p_note text
)
returns public.dispute_case_events
language plpgsql
security definer
set search_path = ''
as $$
declare
  event public.dispute_case_events;
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator role required';
  end if;

  if p_event_type not in (
    'internal_note',
    'customer_contacted',
    'carrier_contacted'
  ) then
    raise exception 'Invalid dispute event type';
  end if;

  if nullif(trim(p_note), '') is null or char_length(p_note) > 2000 then
    raise exception 'A case note between 1 and 2000 characters is required';
  end if;

  if not exists (
    select 1
    from public.dispute_cases dispute
    where dispute.id = p_case_id
      and dispute.status <> 'resolved'
  ) then
    raise exception 'Open dispute case was not found';
  end if;

  update public.dispute_cases
  set status = 'in_review'
  where id = p_case_id
    and status = 'open';

  insert into public.dispute_case_events (
    case_id,
    actor_id,
    event_type,
    note
  ) values (
    p_case_id,
    (select auth.uid()),
    p_event_type,
    trim(p_note)
  )
  returning * into event;

  return event;
end;
$$;

revoke all on function public.record_dispute_case_event(uuid, text, text)
  from public;
grant execute on function public.record_dispute_case_event(uuid, text, text)
  to authenticated;

create or replace function public.resolve_dispute_case(
  p_case_id uuid,
  p_resolution_type text,
  p_resolution_note text,
  p_customer_refund_cents integer default 0,
  p_carrier_payout_cents integer default 0
)
returns public.dispute_cases
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_administrator_id uuid := (select auth.uid());
  dispute public.dispute_cases;
  payment public.protected_payments;
  previous_state public.delivery_state;
  final_state public.delivery_state;
  final_refund integer;
  final_payout integer;
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator role required';
  end if;

  if p_resolution_type not in (
    'full_refund',
    'partial_refund',
    'carrier_payout',
    'dismissed'
  ) then
    raise exception 'Invalid dispute resolution';
  end if;

  if nullif(trim(p_resolution_note), '') is null
     or char_length(p_resolution_note) > 2000 then
    raise exception 'A resolution note between 1 and 2000 characters is required';
  end if;

  select *
  into dispute
  from public.dispute_cases
  where id = p_case_id
  for update;

  if dispute.id is null or dispute.status = 'resolved' then
    raise exception 'Open dispute case was not found';
  end if;

  select *
  into payment
  from public.protected_payments
  where request_id = dispute.request_id
  for update;

  if payment.id is null then
    raise exception 'Protected payment was not found';
  end if;

  select request.state
  into previous_state
  from public.delivery_requests request
  where request.id = dispute.request_id
  for update;

  if previous_state <> 'disputed' then
    raise exception 'Delivery is not in dispute';
  end if;

  if p_resolution_type = 'full_refund' then
    final_refund := payment.amount_cents;
    final_payout := 0;
    final_state := 'cancelled';
  elsif p_resolution_type = 'partial_refund' then
    if p_customer_refund_cents <= 0 or p_carrier_payout_cents <= 0 then
      raise exception 'Partial resolution requires both refund and payout amounts';
    end if;
    if p_customer_refund_cents + p_carrier_payout_cents > payment.amount_cents then
      raise exception 'Resolution allocation exceeds protected payment';
    end if;
    final_refund := p_customer_refund_cents;
    final_payout := p_carrier_payout_cents;
    final_state := 'completed';
  else
    final_refund := 0;
    final_payout := payment.carrier_earning_cents;
    final_state := 'completed';
  end if;

  update public.protected_payments
  set state = case
        when p_resolution_type = 'full_refund' then 'refunded'
        when p_resolution_type = 'partial_refund' then 'partially_refunded'
        else 'released'
      end,
      customer_refund_cents = final_refund,
      carrier_paid_cents = final_payout,
      refunded_at = case when final_refund > 0 then now() else null end,
      released_at = case when final_payout > 0 then now() else null end
  where id = payment.id;

  update public.delivery_requests
  set state = final_state
  where id = dispute.request_id;

  update public.dispute_cases
  set status = 'resolved',
      resolution_type = p_resolution_type,
      resolution_note = trim(p_resolution_note),
      customer_refund_cents = final_refund,
      carrier_payout_cents = final_payout,
      resolved_by = current_administrator_id,
      resolved_at = now()
  where id = p_case_id
  returning * into dispute;

  insert into public.dispute_case_events (
    case_id,
    actor_id,
    event_type,
    note,
    metadata
  ) values (
    p_case_id,
    current_administrator_id,
    'case_resolved',
    trim(p_resolution_note),
    jsonb_build_object(
      'resolution_type', p_resolution_type,
      'customer_refund_cents', final_refund,
      'carrier_payout_cents', final_payout
    )
  );

  insert into public.delivery_events (
    request_id,
    actor_id,
    event_type,
    from_state,
    to_state,
    metadata,
    idempotency_key
  ) values (
    dispute.request_id,
    current_administrator_id,
    'dispute_resolved',
    previous_state,
    final_state,
    jsonb_build_object(
      'resolution_type', p_resolution_type,
      'customer_refund_cents', final_refund,
      'carrier_payout_cents', final_payout
    ),
    gen_random_uuid()
  );

  insert into public.delivery_messages (
    request_id,
    sender_id,
    message_type,
    body
  ) values (
    dispute.request_id,
    current_administrator_id,
    'system',
    'ONYA Operations resolved the delivery dispute: '
      || replace(p_resolution_type, '_', ' ') || '.'
  );

  return dispute;
end;
$$;

revoke all on function public.resolve_dispute_case(
  uuid,
  text,
  text,
  integer,
  integer
) from public;
grant execute on function public.resolve_dispute_case(
  uuid,
  text,
  text,
  integer,
  integer
) to authenticated;
