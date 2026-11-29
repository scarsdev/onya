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
