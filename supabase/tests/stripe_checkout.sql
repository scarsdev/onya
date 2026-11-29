\set ON_ERROR_STOP on

begin;

delete from public.delivery_messages
where request_id = '20000000-0000-0000-0000-000000000106'
  and body like 'Protected payment authorised by Stripe.%';
delete from public.delivery_verifications
where request_id = '20000000-0000-0000-0000-000000000106';
delete from public.delivery_assignments
where request_id = '20000000-0000-0000-0000-000000000106';
delete from public.protected_payments
where request_id = '20000000-0000-0000-0000-000000000106';
delete from public.stripe_checkout_attempts
where request_id = '20000000-0000-0000-0000-000000000106';
update public.delivery_requests
set state = 'offer_selected'
where id = '20000000-0000-0000-0000-000000000106';

select set_config(
  'request.jwt.claim.sub',
  '10000000-0000-0000-0000-000000000003',
  true
);
select set_config('request.jwt.claim.role', 'authenticated', true);

select attempt_id, amount_cents
from public.prepare_stripe_checkout(
  '20000000-0000-0000-0000-000000000106'
)
\gset first_

select attempt_id
from public.prepare_stripe_checkout(
  '20000000-0000-0000-0000-000000000106'
)
\gset retry_

select public.register_stripe_checkout_session(
  :'first_attempt_id',
  'cs_test_onya_integration',
  'https://checkout.stripe.test/onya-integration',
  now() + interval '30 minutes'
);

select set_config('request.jwt.claim.role', 'service_role', true);

select public.finalise_stripe_checkout(
  'evt_onya_integration',
  'checkout.session.completed',
  'cs_test_onya_integration',
  'pi_onya_integration',
  :'first_amount_cents',
  'paid'
);

-- A repeated webhook must be a no-op, not a second payment or transition.
select public.finalise_stripe_checkout(
  'evt_onya_integration',
  'checkout.session.completed',
  'cs_test_onya_integration',
  'pi_onya_integration',
  :'first_amount_cents',
  'paid'
);

do $$
declare
  attempt_count integer;
  payment_count integer;
  stripe_message_count integer;
  provider_event_count integer;
  final_state public.delivery_state;
begin
  select count(*)
  into attempt_count
  from public.stripe_checkout_attempts
  where request_id = '20000000-0000-0000-0000-000000000106';

  select count(*)
  into payment_count
  from public.protected_payments
  where request_id = '20000000-0000-0000-0000-000000000106'
    and provider = 'stripe'
    and provider_reference = 'pi_onya_integration';

  select count(*)
  into stripe_message_count
  from public.delivery_messages
  where request_id = '20000000-0000-0000-0000-000000000106'
    and body like 'Protected payment authorised by Stripe.%';

  select count(*)
  into provider_event_count
  from public.stripe_provider_events
  where event_id = 'evt_onya_integration'
    and processing_state = 'processed';

  select state
  into final_state
  from public.delivery_requests
  where id = '20000000-0000-0000-0000-000000000106';

  if attempt_count <> 1 then
    raise exception 'Retry created more than one Stripe checkout attempt';
  end if;
  if payment_count <> 1 then
    raise exception 'Expected exactly one Stripe protected payment';
  end if;
  if stripe_message_count <> 1 then
    raise exception 'Expected exactly one Stripe system message';
  end if;
  if provider_event_count <> 1 then
    raise exception 'Expected exactly one processed provider event';
  end if;
  if final_state <> 'accepted' then
    raise exception 'Expected accepted delivery, got %', final_state;
  end if;
end;
$$;

rollback;

select 'stripe checkout integration passed' as result;
