-- Stripe checkout failures and the configurable delivery confirmation window.

insert into public.feature_flags (key, enabled, configuration)
values (
  'automatic_delivery_confirmation',
  true,
  '{"review_window_hours": 48}'::jsonb
)
on conflict (key) do nothing;

create or replace function public.record_stripe_checkout_failure(
  p_event_id text,
  p_event_type text,
  p_provider_session_reference text,
  p_attempt_state text
)
returns public.stripe_checkout_attempts
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempt public.stripe_checkout_attempts;
begin
  if (select auth.role()) <> 'service_role' then
    raise exception 'Service role required';
  end if;

  if p_attempt_state not in ('expired', 'failed') then
    raise exception 'Invalid Stripe checkout failure state';
  end if;

  insert into public.stripe_provider_events (
    event_id,
    event_type,
    provider_object_reference
  ) values (
    p_event_id,
    p_event_type,
    p_provider_session_reference
  )
  on conflict (event_id) do nothing;

  select *
  into attempt
  from public.stripe_checkout_attempts checkout_attempt
  where checkout_attempt.provider_session_reference =
    p_provider_session_reference
  for update;

  if attempt.id is null then
    update public.stripe_provider_events
    set processing_state = 'ignored',
        processed_at = now()
    where event_id = p_event_id;
    return null;
  end if;

  update public.stripe_checkout_attempts
  set state = case
        when state = 'pending' then p_attempt_state
        else state
      end,
      completed_at = case
        when state = 'pending' then now()
        else completed_at
      end
  where id = attempt.id
  returning * into attempt;

  update public.stripe_provider_events
  set processing_state = 'processed',
      processed_at = now()
  where event_id = p_event_id;

  insert into public.notifications (
    user_id,
    request_id,
    notification_type,
    title,
    body,
    action_path
  )
  select
    attempt.customer_id,
    attempt.request_id,
    'payment_required',
    'Payment was not completed',
    case
      when p_attempt_state = 'expired'
        then 'Your secure Stripe checkout expired. Open the request to try again.'
      else 'Stripe could not complete the payment. Open the request to try again.'
    end,
    '/requests/' || attempt.request_id || '/published'
  where attempt.state = p_attempt_state
    and not exists (
      select 1
      from public.notifications notification
      where notification.user_id = attempt.customer_id
        and notification.request_id = attempt.request_id
        and notification.notification_type = 'payment_required'
        and notification.created_at > now() - interval '5 minutes'
    );

  return attempt;
end;
$$;

revoke all on function public.record_stripe_checkout_failure(
  text, text, text, text
) from public;
grant execute on function public.record_stripe_checkout_failure(
  text, text, text, text
) to service_role;

create or replace function public.auto_complete_unconfirmed_deliveries()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  review_window_hours integer := 48;
  completed_count integer := 0;
  candidate record;
begin
  select greatest(
    1,
    least(
      168,
      coalesce(
        (flag.configuration ->> 'review_window_hours')::integer,
        48
      )
    )
  )
  into review_window_hours
  from public.feature_flags flag
  where flag.key = 'automatic_delivery_confirmation'
    and flag.enabled;

  if review_window_hours is null then
    return 0;
  end if;

  for candidate in
    select
      request.id,
      request.state,
      payment.id as payment_id,
      payment.provider,
      payment.provider_reference,
      payment.carrier_earning_cents
    from public.delivery_requests request
    join public.protected_payments payment on payment.request_id = request.id
    where request.state = 'delivered_pending_confirmation'
      and request.updated_at <=
        now() - make_interval(hours => review_window_hours)
      and payment.state = 'authorised'
      and not exists (
        select 1
        from public.dispute_cases dispute
        where dispute.request_id = request.id
          and dispute.status <> 'resolved'
      )
    for update of request, payment skip locked
  loop
    update public.delivery_requests
    set state = 'completed'
    where id = candidate.id;

    insert into public.delivery_events (
      request_id,
      actor_id,
      event_type,
      from_state,
      to_state,
      metadata,
      idempotency_key
    ) values (
      candidate.id,
      null,
      'state_transition',
      'delivered_pending_confirmation',
      'completed',
      jsonb_build_object(
        'source', 'automatic_confirmation',
        'review_window_hours', review_window_hours
      ),
      gen_random_uuid()
    );

    insert into public.delivery_messages (
      request_id,
      sender_id,
      message_type,
      body
    ) values (
      candidate.id,
      null,
      'system',
      'The delivery was automatically confirmed after the review window closed without a dispute.'
    );

    if candidate.provider = 'development' then
      update public.protected_payments
      set state = 'released',
          carrier_paid_cents = carrier_earning_cents,
          released_at = now()
      where id = candidate.payment_id;
    else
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
        candidate.payment_id,
        'payout_ready',
        candidate.carrier_earning_cents,
        null,
        candidate.provider_reference,
        'Automatic confirmation window closed. Stripe payout is ready for review.',
        jsonb_build_object('request_id', candidate.id)
      where not exists (
        select 1
        from public.settlement_events event
        where event.payment_id = candidate.payment_id
          and event.event_type = 'payout_ready'
      );
    end if;

    completed_count := completed_count + 1;
  end loop;

  return completed_count;
end;
$$;

revoke all on function public.auto_complete_unconfirmed_deliveries()
  from public;

do $$
begin
  if not exists (
    select 1 from cron.job where jobname = 'onya-auto-complete-deliveries'
  ) then
    perform cron.schedule(
      'onya-auto-complete-deliveries',
      '*/15 * * * *',
      'select public.auto_complete_unconfirmed_deliveries();'
    );
  end if;
end;
$$;
