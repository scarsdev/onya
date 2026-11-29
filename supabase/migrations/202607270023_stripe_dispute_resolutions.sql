-- Provider-backed Stripe dispute resolutions.
--
-- The administrator chooses an allocation, the Edge Function performs the
-- idempotent Stripe refund and/or carrier transfer, and only then is the local
-- dispute/payment ledger finalised.

create table public.stripe_dispute_resolution_attempts (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null unique
    references public.dispute_cases (id) on delete cascade,
  payment_id uuid not null
    references public.protected_payments (id) on delete cascade,
  request_id uuid not null
    references public.delivery_requests (id) on delete cascade,
  resolution_type text not null
    check (
      resolution_type in (
        'full_refund',
        'partial_refund',
        'carrier_payout',
        'dismissed'
      )
    ),
  customer_refund_cents integer not null
    check (customer_refund_cents >= 0),
  carrier_payout_cents integer not null
    check (carrier_payout_cents >= 0),
  provider_payment_reference text not null,
  provider_account_reference text,
  provider_refund_reference text unique,
  provider_transfer_reference text unique,
  state text not null default 'pending'
    check (state in ('pending', 'provider_succeeded', 'finalised', 'failed')),
  idempotency_key uuid not null unique default gen_random_uuid(),
  requested_by uuid not null references public.profiles (id),
  resolution_note text not null
    check (char_length(trim(resolution_note)) between 1 and 2000),
  provider_error_code text,
  provider_error_message text,
  requested_at timestamptz not null default now(),
  provider_completed_at timestamptz,
  finalised_at timestamptz,
  updated_at timestamptz not null default now()
);

create trigger stripe_dispute_resolution_attempts_set_updated_at
before update on public.stripe_dispute_resolution_attempts
for each row execute function public.set_updated_at();

alter table public.stripe_dispute_resolution_attempts enable row level security;

grant select on public.stripe_dispute_resolution_attempts to authenticated;
revoke insert, update, delete on public.stripe_dispute_resolution_attempts
  from authenticated;

create policy stripe_dispute_resolution_attempts_select_admin
  on public.stripe_dispute_resolution_attempts for select
  to authenticated
  using ((select public.is_current_user_admin()));

create or replace function public.prepare_stripe_dispute_resolution(
  p_case_id uuid,
  p_resolution_type text,
  p_resolution_note text,
  p_customer_refund_cents integer default 0,
  p_carrier_payout_cents integer default 0
)
returns table (
  attempt_id uuid,
  attempt_state text,
  case_id uuid,
  payment_id uuid,
  request_id uuid,
  resolution_type text,
  customer_refund_cents integer,
  carrier_payout_cents integer,
  provider_payment_reference text,
  provider_account_reference text,
  idempotency_key uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_administrator_id uuid := (select auth.uid());
  dispute public.dispute_cases;
  payment public.protected_payments;
  assignment public.delivery_assignments;
  payout_account public.carrier_payout_accounts;
  attempt public.stripe_dispute_resolution_attempts;
  final_refund integer;
  final_payout integer;
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator role required';
  end if;

  select *
  into attempt
  from public.stripe_dispute_resolution_attempts existing
  where existing.case_id = p_case_id
  for update;

  if attempt.id is not null then
    if attempt.resolution_type <> p_resolution_type
       or (
         p_resolution_type = 'partial_refund'
         and (
           attempt.customer_refund_cents <> p_customer_refund_cents
           or attempt.carrier_payout_cents <> p_carrier_payout_cents
         )
       ) then
      raise exception 'A different Stripe resolution is already in progress';
    end if;

    return query
    select
      attempt.id,
      attempt.state,
      attempt.case_id,
      attempt.payment_id,
      attempt.request_id,
      attempt.resolution_type,
      attempt.customer_refund_cents,
      attempt.carrier_payout_cents,
      attempt.provider_payment_reference,
      attempt.provider_account_reference,
      attempt.idempotency_key;
    return;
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
  from public.protected_payments payment_row
  where payment_row.request_id = dispute.request_id
  for update;

  if payment.id is null
     or payment.provider <> 'stripe'
     or payment.state <> 'authorised'
     or payment.provider_reference !~ '^pi_[A-Za-z0-9]+$' then
    raise exception 'Authorised Stripe protected payment was not found';
  end if;

  if not exists (
    select 1
    from public.delivery_requests request
    where request.id = dispute.request_id
      and request.state = 'disputed'
  ) then
    raise exception 'Delivery is not in dispute';
  end if;

  if p_resolution_type = 'full_refund' then
    final_refund := payment.amount_cents;
    final_payout := 0;
  elsif p_resolution_type = 'partial_refund' then
    if p_customer_refund_cents <= 0 or p_carrier_payout_cents <= 0 then
      raise exception 'Partial resolution requires both refund and payout amounts';
    end if;
    if p_customer_refund_cents + p_carrier_payout_cents > payment.amount_cents then
      raise exception 'Resolution allocation exceeds protected payment';
    end if;
    final_refund := p_customer_refund_cents;
    final_payout := p_carrier_payout_cents;
  else
    final_refund := 0;
    final_payout := payment.carrier_earning_cents;
  end if;

  select *
  into assignment
  from public.delivery_assignments assignment_row
  where assignment_row.request_id = dispute.request_id;

  if final_payout > 0 then
    select *
    into payout_account
    from public.carrier_payout_accounts account
    where account.carrier_id = assignment.carrier_id;

    if payout_account.carrier_id is null
       or payout_account.provider <> 'stripe'
       or payout_account.onboarding_state <> 'enabled'
       or not payout_account.payouts_enabled
       or payout_account.livemode then
      raise exception 'Carrier Stripe payout account is not ready in test mode';
    end if;
  end if;

  insert into public.stripe_dispute_resolution_attempts (
    case_id,
    payment_id,
    request_id,
    resolution_type,
    customer_refund_cents,
    carrier_payout_cents,
    provider_payment_reference,
    provider_account_reference,
    requested_by,
    resolution_note
  ) values (
    dispute.id,
    payment.id,
    payment.request_id,
    p_resolution_type,
    final_refund,
    final_payout,
    payment.provider_reference,
    case when final_payout > 0
      then payout_account.provider_account_reference
      else null
    end,
    current_administrator_id,
    trim(p_resolution_note)
  )
  returning * into attempt;

  return query
  select
    attempt.id,
    attempt.state,
    attempt.case_id,
    attempt.payment_id,
    attempt.request_id,
    attempt.resolution_type,
    attempt.customer_refund_cents,
    attempt.carrier_payout_cents,
    attempt.provider_payment_reference,
    attempt.provider_account_reference,
    attempt.idempotency_key;
end;
$$;

revoke all on function public.prepare_stripe_dispute_resolution(
  uuid, text, text, integer, integer
) from public;
grant execute on function public.prepare_stripe_dispute_resolution(
  uuid, text, text, integer, integer
) to authenticated;

create or replace function public.record_stripe_dispute_provider_success(
  p_attempt_id uuid,
  p_provider_refund_reference text,
  p_provider_transfer_reference text
)
returns public.stripe_dispute_resolution_attempts
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempt public.stripe_dispute_resolution_attempts;
begin
  if (select auth.role()) <> 'service_role' then
    raise exception 'Service role required';
  end if;

  select *
  into attempt
  from public.stripe_dispute_resolution_attempts
  where id = p_attempt_id
  for update;

  if attempt.id is null then
    raise exception 'Stripe dispute resolution attempt was not found';
  end if;

  if attempt.customer_refund_cents > 0
     and coalesce(p_provider_refund_reference, '') !~ '^re_[A-Za-z0-9]+$' then
    raise exception 'Stripe refund confirmation is required';
  end if;

  if attempt.carrier_payout_cents > 0
     and coalesce(p_provider_transfer_reference, '') !~ '^tr_[A-Za-z0-9]+$' then
    raise exception 'Stripe transfer confirmation is required';
  end if;

  update public.stripe_dispute_resolution_attempts
  set state = 'provider_succeeded',
      provider_refund_reference =
        coalesce(p_provider_refund_reference, provider_refund_reference),
      provider_transfer_reference =
        coalesce(p_provider_transfer_reference, provider_transfer_reference),
      provider_error_code = null,
      provider_error_message = null,
      provider_completed_at = coalesce(provider_completed_at, now())
  where id = attempt.id
  returning * into attempt;

  return attempt;
end;
$$;

revoke all on function public.record_stripe_dispute_provider_success(
  uuid, text, text
) from public;
grant execute on function public.record_stripe_dispute_provider_success(
  uuid, text, text
) to service_role;

create or replace function public.finalise_stripe_dispute_resolution_attempt(
  p_attempt_id uuid
)
returns public.stripe_dispute_resolution_attempts
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempt public.stripe_dispute_resolution_attempts;
  dispute public.dispute_cases;
  payment public.protected_payments;
begin
  if (select auth.role()) <> 'service_role' then
    raise exception 'Service role required';
  end if;

  select *
  into attempt
  from public.stripe_dispute_resolution_attempts
  where id = p_attempt_id
  for update;

  if attempt.id is null then
    raise exception 'Stripe dispute resolution attempt was not found';
  end if;

  select *
  into dispute
  from public.dispute_cases
  where id = attempt.case_id;

  select *
  into payment
  from public.protected_payments
  where id = attempt.payment_id;

  if attempt.state not in ('provider_succeeded', 'finalised')
     or dispute.status <> 'resolved'
     or dispute.resolution_type <> attempt.resolution_type
     or dispute.customer_refund_cents <> attempt.customer_refund_cents
     or dispute.carrier_payout_cents <> attempt.carrier_payout_cents
     or payment.customer_refund_cents <> attempt.customer_refund_cents
     or payment.carrier_paid_cents <> attempt.carrier_payout_cents then
    raise exception 'Local dispute ledger does not match the Stripe resolution';
  end if;

  update public.stripe_dispute_resolution_attempts
  set state = 'finalised',
      finalised_at = coalesce(finalised_at, now())
  where id = attempt.id
  returning * into attempt;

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
    attempt.payment_id,
    case
      when attempt.resolution_type = 'full_refund' then 'refund_issued'
      when attempt.resolution_type = 'partial_refund'
        then 'partial_refund_issued'
      else 'payout_released'
    end,
    case
      when attempt.customer_refund_cents > 0
        then attempt.customer_refund_cents
      else attempt.carrier_payout_cents
    end,
    attempt.requested_by,
    coalesce(
      attempt.provider_refund_reference,
      attempt.provider_transfer_reference
    ),
    attempt.resolution_note,
    jsonb_build_object(
      'stripe_dispute_attempt_id', attempt.id,
      'provider_refund_reference', attempt.provider_refund_reference,
      'provider_transfer_reference', attempt.provider_transfer_reference
    )
  where not exists (
    select 1
    from public.settlement_events event
    where event.payment_id = attempt.payment_id
      and event.metadata ->> 'stripe_dispute_attempt_id' = attempt.id::text
  );

  return attempt;
end;
$$;

revoke all on function public.finalise_stripe_dispute_resolution_attempt(uuid)
  from public;
grant execute on function public.finalise_stripe_dispute_resolution_attempt(uuid)
  to service_role;
