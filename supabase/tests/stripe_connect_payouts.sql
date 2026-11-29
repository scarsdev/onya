\set ON_ERROR_STOP on

begin;

update public.protected_payments
set provider = 'stripe',
    provider_reference = 'pi_onyapayouttest',
    state = 'authorised',
    carrier_paid_cents = 0,
    released_at = null
where request_id = '20000000-0000-0000-0000-000000000108';

update public.carrier_payout_accounts
set provider = 'stripe',
    provider_account_reference = 'acct_onyatestcarrier',
    onboarding_state = 'enabled',
    payouts_enabled = true,
    requirements_due = '{}',
    livemode = false,
    last_synced_at = now()
where carrier_id = '10000000-0000-0000-0000-000000000002';

select set_config(
  'request.jwt.claim.sub',
  '10000000-0000-0000-0000-000000000006',
  true
);
select set_config('request.jwt.claim.role', 'authenticated', true);

select attempt_id, payment_id, amount_cents, idempotency_key
from public.prepare_stripe_payout_transfer(
  (
    select id
    from public.protected_payments
    where request_id = '20000000-0000-0000-0000-000000000108'
  ),
  'Completed delivery approved for Stripe transfer.'
)
\gset first_

select attempt_id, idempotency_key
from public.prepare_stripe_payout_transfer(
  :'first_payment_id',
  'Completed delivery approved for Stripe transfer retry.'
)
\gset retry_

select set_config('request.jwt.claim.role', 'service_role', true);

select public.finalise_stripe_payout_transfer(
  :'first_attempt_id',
  'tr_onyapayouttest',
  'ch_onyapayouttest'
);

-- Replaying the same provider confirmation must not duplicate money or events.
select public.finalise_stripe_payout_transfer(
  :'first_attempt_id',
  'tr_onyapayouttest',
  'ch_onyapayouttest'
);

do $$
declare
  attempt_count integer;
  payout_event_count integer;
  payout_notification_count integer;
  payment_state text;
  carrier_paid integer;
begin
  select count(*)
  into attempt_count
  from public.payout_transfer_attempts attempt
  join public.protected_payments payment on payment.id = attempt.payment_id
  where payment.request_id = '20000000-0000-0000-0000-000000000108'
    and attempt.state = 'succeeded'
    and attempt.provider_transfer_reference = 'tr_onyapayouttest';

  select state, carrier_paid_cents
  into payment_state, carrier_paid
  from public.protected_payments
  where request_id = '20000000-0000-0000-0000-000000000108';

  select count(*)
  into payout_event_count
  from public.settlement_events event
  join public.protected_payments payment on payment.id = event.payment_id
  where payment.request_id = '20000000-0000-0000-0000-000000000108'
    and event.event_type = 'payout_released'
    and event.provider_reference = 'tr_onyapayouttest';

  select count(*)
  into payout_notification_count
  from public.notifications
  where request_id = '20000000-0000-0000-0000-000000000108'
    and notification_type = 'payment_update'
    and body like '%Stripe test mode%';

  if attempt_count <> 1 then
    raise exception 'Expected exactly one successful Stripe transfer attempt';
  end if;
  if payment_state <> 'released'
     or carrier_paid <> (
       select carrier_earning_cents
       from public.protected_payments
       where request_id = '20000000-0000-0000-0000-000000000108'
     ) then
    raise exception 'Protected payment was not released for the full carrier amount';
  end if;
  if payout_event_count <> 1 then
    raise exception 'Expected exactly one Stripe payout settlement event';
  end if;
  if payout_notification_count <> 1 then
    raise exception 'Expected exactly one carrier payout notification';
  end if;
end;
$$;

rollback;

select 'stripe connect payout integration passed' as result;
