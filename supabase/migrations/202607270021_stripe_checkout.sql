-- Stripe Checkout adapter for customer protected payments.
--
-- Card details remain on Stripe-hosted Checkout. The local database keeps an
-- idempotent attempt ledger and only creates a protected payment after Stripe
-- reports the Checkout Session as paid.

create table public.stripe_checkout_attempts (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.delivery_requests (id) on delete cascade,
  customer_id uuid not null references public.profiles (id),
  amount_cents integer not null check (amount_cents > 0),
  state text not null default 'pending'
    check (state in ('pending', 'paid', 'expired', 'failed')),
  provider_session_reference text unique,
  provider_payment_reference text,
  checkout_url text,
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index stripe_checkout_attempts_one_pending_request_idx
  on public.stripe_checkout_attempts (request_id)
  where state = 'pending';

create index stripe_checkout_attempts_customer_created_idx
  on public.stripe_checkout_attempts (customer_id, created_at desc);

create trigger stripe_checkout_attempts_set_updated_at
before update on public.stripe_checkout_attempts
for each row execute function public.set_updated_at();

create table public.stripe_provider_events (
  event_id text primary key,
  event_type text not null,
  provider_object_reference text,
  processing_state text not null default 'processing'
    check (processing_state in ('processing', 'processed', 'ignored')),
  processed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.stripe_checkout_attempts enable row level security;
alter table public.stripe_provider_events enable row level security;

grant select on public.stripe_checkout_attempts to authenticated;
revoke insert, update, delete on public.stripe_checkout_attempts from authenticated;
revoke all on public.stripe_provider_events from authenticated;

create policy stripe_checkout_attempts_select_own
  on public.stripe_checkout_attempts for select
  to authenticated
  using (customer_id = (select auth.uid()));

create policy stripe_checkout_attempts_select_admin
  on public.stripe_checkout_attempts for select
  to authenticated
  using ((select public.is_current_user_admin()));

create or replace function public.prepare_stripe_checkout(
  p_request_id uuid
)
returns table (
  attempt_id uuid,
  request_id uuid,
  amount_cents integer,
  item_name text,
  provider_session_reference text,
  checkout_url text,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  current_request public.delivery_requests;
  selected_offer public.offers;
  current_attempt public.stripe_checkout_attempts;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  -- Serialise checkout creation for one delivery, including concurrent taps.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_request_id::text, 0)
  );

  select *
    into current_request
    from public.delivery_requests
   where id = p_request_id
     and customer_id = current_user_id
     and state = 'offer_selected'
   for update;

  if current_request.id is null then
    raise exception 'Selected request is not ready for Stripe Checkout';
  end if;

  if exists (
    select 1
      from public.protected_payments payment
     where payment.request_id = p_request_id
  ) then
    raise exception 'Protected payment is already authorised';
  end if;

  select offer.*
    into selected_offer
    from public.offers offer
   where offer.request_id = p_request_id
     and offer.state = 'accepted'
   for update;

  if selected_offer.id is null then
    raise exception 'Accepted offer not found';
  end if;

  update public.stripe_checkout_attempts attempt
     set state = 'expired'
   where attempt.request_id = p_request_id
     and attempt.state = 'pending'
     and attempt.expires_at <= now();

  select attempt.*
    into current_attempt
    from public.stripe_checkout_attempts attempt
   where attempt.request_id = p_request_id
     and attempt.state = 'pending'
   for update;

  if current_attempt.id is null then
    insert into public.stripe_checkout_attempts (
      request_id,
      customer_id,
      amount_cents
    ) values (
      p_request_id,
      current_user_id,
      selected_offer.amount_cents
    )
    returning * into current_attempt;
  elsif current_attempt.amount_cents <> selected_offer.amount_cents then
    raise exception 'Accepted offer amount changed during checkout';
  end if;

  return query
  select
    current_attempt.id,
    current_attempt.request_id,
    current_attempt.amount_cents,
    coalesce(
      (
        select item.name
          from public.delivery_items item
         where item.request_id = p_request_id
         order by item.created_at
         limit 1
      ),
      'Regional delivery'
    ),
    current_attempt.provider_session_reference,
    current_attempt.checkout_url,
    current_attempt.expires_at;
end;
$$;

revoke all on function public.prepare_stripe_checkout(uuid) from public;
grant execute on function public.prepare_stripe_checkout(uuid) to authenticated;

create or replace function public.get_my_stripe_checkout(
  p_request_id uuid
)
returns table (
  attempt_id uuid,
  request_id uuid,
  amount_cents integer,
  provider_session_reference text,
  checkout_url text,
  attempt_state text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    attempt.id,
    attempt.request_id,
    attempt.amount_cents,
    attempt.provider_session_reference,
    attempt.checkout_url,
    attempt.state
  from public.stripe_checkout_attempts attempt
  where attempt.request_id = p_request_id
    and attempt.customer_id = (select auth.uid())
  order by attempt.created_at desc
  limit 1;
$$;

revoke all on function public.get_my_stripe_checkout(uuid) from public;
grant execute on function public.get_my_stripe_checkout(uuid) to authenticated;

create or replace function public.register_stripe_checkout_session(
  p_attempt_id uuid,
  p_provider_session_reference text,
  p_checkout_url text,
  p_expires_at timestamptz
)
returns public.stripe_checkout_attempts
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_attempt public.stripe_checkout_attempts;
begin
  if nullif(trim(p_provider_session_reference), '') is null
     or nullif(trim(p_checkout_url), '') is null then
    raise exception 'Stripe Checkout Session details are required';
  end if;

  update public.stripe_checkout_attempts
     set provider_session_reference = p_provider_session_reference,
         checkout_url = p_checkout_url,
         expires_at = p_expires_at
   where id = p_attempt_id
     and customer_id = (select auth.uid())
     and state = 'pending'
     and (
       provider_session_reference is null
       or provider_session_reference = p_provider_session_reference
     )
   returning * into current_attempt;

  if current_attempt.id is null then
    raise exception 'Pending Stripe checkout attempt was not found';
  end if;

  return current_attempt;
end;
$$;

revoke all on function public.register_stripe_checkout_session(uuid, text, text, timestamptz)
  from public;
grant execute on function public.register_stripe_checkout_session(uuid, text, text, timestamptz)
  to authenticated;

create or replace function public.finalise_stripe_checkout(
  p_event_id text,
  p_event_type text,
  p_provider_session_reference text,
  p_provider_payment_reference text,
  p_amount_cents integer,
  p_payment_status text
)
returns public.delivery_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_attempt public.stripe_checkout_attempts;
  current_request public.delivery_requests;
  selected_offer public.offers;
  payment public.protected_payments;
  fee_cents integer;
begin
  if (select auth.role()) <> 'service_role' then
    raise exception 'Service role required';
  end if;

  if p_payment_status <> 'paid' then
    raise exception 'Stripe Checkout Session is not paid';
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

  if not found then
    select request.*
      into current_request
      from public.stripe_checkout_attempts attempt
      join public.delivery_requests request on request.id = attempt.request_id
     where attempt.provider_session_reference = p_provider_session_reference;
    return current_request;
  end if;

  select *
    into current_attempt
    from public.stripe_checkout_attempts
   where provider_session_reference = p_provider_session_reference
   for update;

  if current_attempt.id is null then
    raise exception 'Stripe checkout attempt was not found';
  end if;

  if current_attempt.amount_cents <> p_amount_cents then
    raise exception 'Stripe amount does not match accepted offer';
  end if;

  select *
    into current_request
    from public.delivery_requests
   where id = current_attempt.request_id
   for update;

  select *
    into selected_offer
    from public.offers
   where request_id = current_attempt.request_id
     and state = 'accepted'
   for update;

  if selected_offer.id is null
     or selected_offer.amount_cents <> current_attempt.amount_cents then
    raise exception 'Accepted offer no longer matches checkout';
  end if;

  select *
    into payment
    from public.protected_payments
   where request_id = current_attempt.request_id
   for update;

  if payment.id is not null then
    if payment.provider <> 'stripe'
       or payment.provider_reference <> p_provider_payment_reference then
      raise exception 'Request already has a different protected payment';
    end if;
  else
    if current_request.state not in ('offer_selected', 'payment_required') then
      raise exception 'Request is not ready for Stripe payment finalisation';
    end if;

    fee_cents := greatest(
      100,
      round(selected_offer.amount_cents * 0.10)::integer
    );

    insert into public.delivery_assignments (
      request_id,
      offer_id,
      customer_id,
      carrier_id
    ) values (
      current_attempt.request_id,
      selected_offer.id,
      current_attempt.customer_id,
      selected_offer.carrier_id
    )
    on conflict (request_id) do nothing;

    insert into public.protected_payments (
      request_id,
      provider,
      provider_reference,
      state,
      amount_cents,
      platform_fee_cents,
      carrier_earning_cents
    ) values (
      current_attempt.request_id,
      'stripe',
      p_provider_payment_reference,
      'authorised',
      selected_offer.amount_cents,
      fee_cents,
      selected_offer.amount_cents - fee_cents
    )
    returning * into payment;

    insert into public.delivery_verifications (
      request_id,
      pickup_pin_digest,
      delivery_pin_digest
    ) values (
      current_attempt.request_id,
      encode(extensions.digest('2468', 'sha256'), 'hex'),
      encode(extensions.digest('8642', 'sha256'), 'hex')
    )
    on conflict (request_id) do nothing;

    if current_request.state = 'offer_selected' then
      update public.delivery_requests
         set state = 'payment_required'
       where id = current_attempt.request_id;

      insert into public.delivery_events (
        request_id,
        actor_id,
        event_type,
        from_state,
        to_state,
        metadata
      ) values (
        current_attempt.request_id,
        current_attempt.customer_id,
        'state_transition',
        'offer_selected',
        'payment_required',
        jsonb_build_object(
          'source', 'stripe_checkout',
          'provider', 'stripe',
          'session_id', p_provider_session_reference
        )
      );
    end if;

    update public.delivery_requests
       set state = 'accepted'
     where id = current_attempt.request_id
     returning * into current_request;

    insert into public.delivery_events (
      request_id,
      actor_id,
      event_type,
      from_state,
      to_state,
      metadata
    ) values (
      current_attempt.request_id,
      current_attempt.customer_id,
      'state_transition',
      'payment_required',
      'accepted',
      jsonb_build_object(
        'source', 'stripe_checkout',
        'provider', 'stripe',
        'payment_state', 'authorised'
      )
    );

    insert into public.delivery_messages (
      request_id,
      sender_id,
      message_type,
      body
    ) values (
      current_attempt.request_id,
      null,
      'system',
      'Protected payment authorised by Stripe. Exact handoff details are now available to both participants.'
    );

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
      'payment_authorised',
      payment.amount_cents,
      current_attempt.customer_id,
      payment.provider_reference,
      'Customer protected payment was authorised by Stripe.',
      jsonb_build_object('checkout_session_id', p_provider_session_reference)
    );
  end if;

  update public.stripe_checkout_attempts
     set state = 'paid',
         provider_payment_reference = p_provider_payment_reference,
         completed_at = coalesce(completed_at, now())
   where id = current_attempt.id;

  update public.stripe_provider_events
     set processing_state = 'processed',
         processed_at = now()
   where event_id = p_event_id;

  return current_request;
end;
$$;

revoke all on function public.finalise_stripe_checkout(
  text, text, text, text, integer, text
) from public;
grant execute on function public.finalise_stripe_checkout(
  text, text, text, text, integer, text
) to service_role;
