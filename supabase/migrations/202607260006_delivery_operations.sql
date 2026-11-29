-- Complete the local MVP delivery loop with a clearly labelled development
-- payment adapter, participant workspaces, single-use verification codes,
-- messaging and location updates. Provider-backed Stripe, push and GPS remain
-- separate adapters and are not represented as live here.

create table public.delivery_assignments (
  request_id uuid primary key references public.delivery_requests (id) on delete cascade,
  offer_id uuid not null unique references public.offers (id),
  customer_id uuid not null references public.profiles (id),
  carrier_id uuid not null references public.profiles (id),
  assigned_at timestamptz not null default now()
);

create index delivery_assignments_customer_idx
  on public.delivery_assignments (customer_id, assigned_at desc);
create index delivery_assignments_carrier_idx
  on public.delivery_assignments (carrier_id, assigned_at desc);

create table public.protected_payments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.delivery_requests (id) on delete cascade,
  provider text not null default 'development'
    check (provider in ('development', 'stripe')),
  provider_reference text not null,
  state text not null default 'authorised'
    check (state in ('authorised', 'released', 'refunded')),
  amount_cents integer not null check (amount_cents > 0),
  platform_fee_cents integer not null check (platform_fee_cents >= 0),
  carrier_earning_cents integer not null check (carrier_earning_cents >= 0),
  authorised_at timestamptz not null default now(),
  released_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger protected_payments_set_updated_at
before update on public.protected_payments
for each row execute function public.set_updated_at();

create table public.delivery_verifications (
  request_id uuid primary key references public.delivery_requests (id) on delete cascade,
  pickup_pin_digest text not null,
  delivery_pin_digest text not null,
  pickup_verified_at timestamptz,
  delivery_verified_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.delivery_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.delivery_requests (id) on delete cascade,
  sender_id uuid references public.profiles (id),
  message_type text not null default 'user'
    check (message_type in ('user', 'system')),
  body text not null check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index delivery_messages_request_created_idx
  on public.delivery_messages (request_id, created_at);

create table public.current_delivery_locations (
  request_id uuid primary key references public.delivery_requests (id) on delete cascade,
  carrier_id uuid not null references public.profiles (id),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  eta_minutes integer check (eta_minutes is null or eta_minutes >= 0),
  updated_at timestamptz not null default now()
);

alter table public.delivery_assignments enable row level security;
alter table public.protected_payments enable row level security;
alter table public.delivery_verifications enable row level security;
alter table public.delivery_messages enable row level security;
alter table public.current_delivery_locations enable row level security;

grant select on public.delivery_assignments to authenticated;
grant select on public.protected_payments to authenticated;
grant select on public.delivery_verifications to authenticated;
grant select on public.delivery_messages to authenticated;
grant select on public.current_delivery_locations to authenticated;

create policy assignments_select_involved
  on public.delivery_assignments for select
  to authenticated
  using (customer_id = (select auth.uid()) or carrier_id = (select auth.uid()));

create policy payments_select_involved
  on public.protected_payments for select
  to authenticated
  using (
    exists (
      select 1
      from public.delivery_assignments assignment
      where assignment.request_id = protected_payments.request_id
        and (
          assignment.customer_id = (select auth.uid())
          or assignment.carrier_id = (select auth.uid())
        )
    )
  );

create policy verifications_select_involved
  on public.delivery_verifications for select
  to authenticated
  using (
    exists (
      select 1
      from public.delivery_assignments assignment
      where assignment.request_id = delivery_verifications.request_id
        and (
          assignment.customer_id = (select auth.uid())
          or assignment.carrier_id = (select auth.uid())
        )
    )
  );

create policy messages_select_involved
  on public.delivery_messages for select
  to authenticated
  using (
    exists (
      select 1
      from public.delivery_assignments assignment
      where assignment.request_id = delivery_messages.request_id
        and (
          assignment.customer_id = (select auth.uid())
          or assignment.carrier_id = (select auth.uid())
        )
    )
  );

create policy locations_select_involved
  on public.current_delivery_locations for select
  to authenticated
  using (
    exists (
      select 1
      from public.delivery_assignments assignment
      where assignment.request_id = current_delivery_locations.request_id
        and (
          assignment.customer_id = (select auth.uid())
          or assignment.carrier_id = (select auth.uid())
        )
    )
  );

revoke insert, update, delete on public.delivery_assignments from authenticated;
revoke insert, update, delete on public.protected_payments from authenticated;
revoke insert, update, delete on public.delivery_verifications from authenticated;
revoke insert, update, delete on public.delivery_messages from authenticated;
revoke insert, update, delete on public.current_delivery_locations from authenticated;

create or replace function public.is_delivery_participant(
  p_request_id uuid,
  p_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.delivery_assignments assignment
    where assignment.request_id = p_request_id
      and (
        assignment.customer_id = p_user_id
        or assignment.carrier_id = p_user_id
      )
  );
$$;

revoke all on function public.is_delivery_participant(uuid, uuid) from public;

create or replace function public.complete_development_payment(
  p_request_id uuid
)
returns public.delivery_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  current_request public.delivery_requests;
  selected_offer public.offers;
  fee_cents integer;
begin
  select *
    into current_request
    from public.delivery_requests
   where id = p_request_id
     and customer_id = current_user_id
     and state = 'offer_selected'
   for update;

  if current_request.id is null then
    raise exception 'Selected request is not ready for payment';
  end if;

  if not exists (
    select 1 from public.feature_flags
    where key = 'development_payment_adapter' and enabled
  ) then
    raise exception 'Development payment adapter is disabled';
  end if;

  select *
    into selected_offer
    from public.offers
   where request_id = p_request_id
     and state = 'accepted'
   for update;

  if selected_offer.id is null then
    raise exception 'Accepted offer not found';
  end if;

  fee_cents := greatest(100, round(selected_offer.amount_cents * 0.10)::integer);

  insert into public.delivery_assignments (
    request_id,
    offer_id,
    customer_id,
    carrier_id
  ) values (
    p_request_id,
    selected_offer.id,
    current_user_id,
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
    p_request_id,
    'development',
    'dev_' || replace(p_request_id::text, '-', ''),
    'authorised',
    selected_offer.amount_cents,
    fee_cents,
    selected_offer.amount_cents - fee_cents
  )
  on conflict (request_id) do nothing;

  insert into public.delivery_verifications (
    request_id,
    pickup_pin_digest,
    delivery_pin_digest
  ) values (
    p_request_id,
    encode(extensions.digest('2468', 'sha256'), 'hex'),
    encode(extensions.digest('8642', 'sha256'), 'hex')
  )
  on conflict (request_id) do nothing;

  perform public.transition_owned_request(
    p_request_id,
    'payment_required',
    jsonb_build_object(
      'source', 'development_payment_adapter',
      'provider', 'development'
    ),
    gen_random_uuid()
  );

  current_request := public.transition_owned_request(
    p_request_id,
    'accepted',
    jsonb_build_object(
      'source', 'development_payment_adapter',
      'payment_state', 'authorised'
    ),
    gen_random_uuid()
  );

  insert into public.delivery_messages (
    request_id,
    sender_id,
    message_type,
    body
  ) values (
    p_request_id,
    null,
    'system',
    'Protected payment authorised in the development adapter. Exact handoff details are now available to both participants.'
  );

  return current_request;
end;
$$;

revoke all on function public.complete_development_payment(uuid) from public;
grant execute on function public.complete_development_payment(uuid)
  to authenticated;

create or replace function public.list_my_deliveries()
returns table (
  request_id uuid,
  delivery_state public.delivery_state,
  my_role text,
  counterpart_name text,
  item_name text,
  pickup_town text,
  destination_town text,
  assigned_amount_cents integer,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    request.id,
    request.state,
    case
      when assignment.customer_id = (select auth.uid()) then 'customer'
      else 'carrier'
    end,
    case
      when assignment.customer_id = (select auth.uid()) then carrier.full_name
      else customer.full_name
    end,
    item.name,
    request.pickup_town,
    request.destination_town,
    offer.amount_cents,
    request.updated_at
  from public.delivery_assignments assignment
  join public.delivery_requests request on request.id = assignment.request_id
  join public.offers offer on offer.id = assignment.offer_id
  join public.profiles customer on customer.id = assignment.customer_id
  join public.profiles carrier on carrier.id = assignment.carrier_id
  left join lateral (
    select delivery_item.name
    from public.delivery_items delivery_item
    where delivery_item.request_id = request.id
    order by delivery_item.created_at
    limit 1
  ) item on true
  where assignment.customer_id = (select auth.uid())
     or assignment.carrier_id = (select auth.uid())
  order by
    case when request.state in ('completed', 'cancelled') then 1 else 0 end,
    request.updated_at desc;
$$;

revoke all on function public.list_my_deliveries() from public;
grant execute on function public.list_my_deliveries() to authenticated;

create or replace function public.get_delivery_workspace(
  p_request_id uuid
)
returns table (
  request_id uuid,
  delivery_state public.delivery_state,
  my_role text,
  counterpart_name text,
  item_name text,
  item_description text,
  pickup_town text,
  destination_town text,
  pickup_address_line text,
  destination_address_line text,
  pickup_contact_name text,
  destination_contact_name text,
  customer_name text,
  carrier_name text,
  vehicle_type public.vehicle_type,
  refrigerated boolean,
  assigned_amount_cents integer,
  payment_state text,
  platform_fee_cents integer,
  carrier_earning_cents integer,
  pickup_verified_at timestamptz,
  delivery_verified_at timestamptz,
  latitude double precision,
  longitude double precision,
  eta_minutes integer,
  location_updated_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    request.id,
    request.state,
    case
      when assignment.customer_id = (select auth.uid()) then 'customer'
      else 'carrier'
    end,
    case
      when assignment.customer_id = (select auth.uid()) then carrier.full_name
      else customer.full_name
    end,
    item.name,
    item.description,
    request.pickup_town,
    request.destination_town,
    request.pickup_address->>'address_line',
    request.destination_address->>'address_line',
    request.pickup_contact->>'name',
    request.destination_contact->>'name',
    customer.full_name,
    carrier.full_name,
    trip.vehicle_type,
    trip.refrigerated,
    offer.amount_cents,
    payment.state,
    payment.platform_fee_cents,
    payment.carrier_earning_cents,
    verification.pickup_verified_at,
    verification.delivery_verified_at,
    location.latitude,
    location.longitude,
    location.eta_minutes,
    location.updated_at,
    request.created_at,
    request.updated_at
  from public.delivery_assignments assignment
  join public.delivery_requests request on request.id = assignment.request_id
  join public.offers offer on offer.id = assignment.offer_id
  join public.profiles customer on customer.id = assignment.customer_id
  join public.profiles carrier on carrier.id = assignment.carrier_id
  left join public.planned_trips trip on trip.id = offer.planned_trip_id
  left join public.protected_payments payment on payment.request_id = request.id
  left join public.delivery_verifications verification
    on verification.request_id = request.id
  left join public.current_delivery_locations location
    on location.request_id = request.id
  left join lateral (
    select delivery_item.name, delivery_item.description
    from public.delivery_items delivery_item
    where delivery_item.request_id = request.id
    order by delivery_item.created_at
    limit 1
  ) item on true
  where assignment.request_id = p_request_id
    and (
      assignment.customer_id = (select auth.uid())
      or assignment.carrier_id = (select auth.uid())
    );
$$;

revoke all on function public.get_delivery_workspace(uuid) from public;
grant execute on function public.get_delivery_workspace(uuid) to authenticated;

create or replace function public.advance_delivery(
  p_request_id uuid,
  p_action text,
  p_pin text default null
)
returns public.delivery_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  assignment public.delivery_assignments;
  current_request public.delivery_requests;
  verification public.delivery_verifications;
  previous_state public.delivery_state;
  next_state public.delivery_state;
  required_role text;
  system_message text;
  payment_provider text;
begin
  select *
    into assignment
    from public.delivery_assignments
   where request_id = p_request_id
     and (
       customer_id = current_user_id
       or carrier_id = current_user_id
     );

  if assignment.request_id is null then
    raise exception 'Delivery not found or not authorised';
  end if;

  select *
    into current_request
    from public.delivery_requests
   where id = p_request_id
   for update;

  if p_action = 'mark_ready' then
    required_role := 'customer';
    next_state := 'ready_for_pickup';
    system_message := 'The collection is ready for pickup.';
    if current_request.state <> 'accepted' then
      raise exception 'Delivery is not ready for this action';
    end if;
  elsif p_action = 'verify_pickup' then
    required_role := 'carrier';
    next_state := 'collected';
    system_message := 'Pickup was verified with the single-use collection code.';
    if current_request.state <> 'ready_for_pickup' then
      raise exception 'Delivery is not ready for pickup verification';
    end if;
    select * into verification
      from public.delivery_verifications
     where request_id = p_request_id
     for update;
    if verification.pickup_verified_at is not null then
      raise exception 'Pickup code has already been used';
    end if;
    if encode(extensions.digest(coalesce(p_pin, ''), 'sha256'), 'hex')
      <> verification.pickup_pin_digest then
      raise exception 'Pickup code is incorrect';
    end if;
    update public.delivery_verifications
       set pickup_verified_at = now()
     where request_id = p_request_id;
  elsif p_action = 'start_transit' then
    required_role := 'carrier';
    next_state := 'in_transit';
    system_message := 'The delivery is now in transit.';
    if current_request.state <> 'collected' then
      raise exception 'Delivery has not been collected';
    end if;
  elsif p_action = 'mark_arriving' then
    required_role := 'carrier';
    next_state := 'arriving';
    system_message := 'The carrier is approaching the destination.';
    if current_request.state <> 'in_transit' then
      raise exception 'Delivery is not in transit';
    end if;
  elsif p_action = 'verify_delivery' then
    required_role := 'carrier';
    next_state := 'delivered_pending_confirmation';
    system_message := 'Delivery handoff was verified with the single-use receiver code.';
    if current_request.state not in ('in_transit', 'arriving') then
      raise exception 'Delivery is not ready for handoff verification';
    end if;
    select * into verification
      from public.delivery_verifications
     where request_id = p_request_id
     for update;
    if verification.delivery_verified_at is not null then
      raise exception 'Delivery code has already been used';
    end if;
    if encode(extensions.digest(coalesce(p_pin, ''), 'sha256'), 'hex')
      <> verification.delivery_pin_digest then
      raise exception 'Delivery code is incorrect';
    end if;
    update public.delivery_verifications
       set delivery_verified_at = now()
     where request_id = p_request_id;
  elsif p_action = 'confirm_delivery' then
    required_role := 'customer';
    next_state := 'completed';
    select payment.provider
      into payment_provider
      from public.protected_payments payment
     where payment.request_id = p_request_id;
    system_message := case
      when payment_provider = 'stripe'
        then 'Delivery confirmed. Carrier earnings are ready for the protected Stripe payout review.'
      else 'Delivery confirmed. Carrier earnings were released.'
    end;
    if current_request.state <> 'delivered_pending_confirmation' then
      raise exception 'Delivery is waiting for another action';
    end if;
  elsif p_action = 'raise_dispute' then
    required_role := 'participant';
    next_state := 'disputed';
    system_message := 'A participant raised a delivery dispute. Payment release is paused.';
    if current_request.state in ('completed', 'cancelled', 'disputed') then
      raise exception 'A dispute cannot be raised in this state';
    end if;
  else
    raise exception 'Unknown delivery action';
  end if;

  if required_role = 'customer' and assignment.customer_id <> current_user_id then
    raise exception 'Customer action required';
  end if;
  if required_role = 'carrier' and assignment.carrier_id <> current_user_id then
    raise exception 'Carrier action required';
  end if;

  if not public.is_valid_delivery_transition(current_request.state, next_state) then
    raise exception 'Invalid delivery transition';
  end if;

  previous_state := current_request.state;

  update public.delivery_requests
     set state = next_state
   where id = p_request_id
   returning * into current_request;

  insert into public.delivery_events (
    request_id,
    actor_id,
    event_type,
    from_state,
    to_state,
    metadata,
    idempotency_key
  ) values (
    p_request_id,
    current_user_id,
    case
      when p_action in ('verify_pickup', 'verify_delivery') then 'verification'
      else 'state_transition'
    end,
    previous_state,
    next_state,
    jsonb_build_object('action', p_action),
    gen_random_uuid()
  );

  insert into public.delivery_messages (
    request_id,
    sender_id,
    message_type,
    body
  ) values (p_request_id, null, 'system', system_message);

  if p_action = 'confirm_delivery' then
    update public.protected_payments
       set state = 'released',
           released_at = now()
     where request_id = p_request_id
       and state = 'authorised'
       and provider = 'development';

    if payment_provider = 'stripe' then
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
        payment.id,
        'payout_ready',
        payment.carrier_earning_cents,
        current_user_id,
        payment.provider_reference,
        'Customer confirmed delivery. Stripe carrier payout is ready for review.',
        jsonb_build_object('request_id', p_request_id)
      from public.protected_payments payment
      where payment.request_id = p_request_id
        and payment.provider = 'stripe'
        and payment.state = 'authorised'
        and not exists (
          select 1
          from public.settlement_events event
          where event.payment_id = payment.id
            and event.event_type = 'payout_ready'
        );
    end if;
  end if;

  return current_request;
end;
$$;

revoke all on function public.advance_delivery(uuid, text, text) from public;
grant execute on function public.advance_delivery(uuid, text, text)
  to authenticated;

create or replace function public.send_delivery_message(
  p_request_id uuid,
  p_body text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  message_id uuid;
begin
  if not public.is_delivery_participant(p_request_id, current_user_id) then
    raise exception 'Delivery not found or not authorised';
  end if;
  if char_length(trim(p_body)) < 1 or char_length(trim(p_body)) > 1000 then
    raise exception 'Message must be between 1 and 1000 characters';
  end if;

  insert into public.delivery_messages (
    request_id,
    sender_id,
    message_type,
    body
  ) values (
    p_request_id,
    current_user_id,
    'user',
    trim(p_body)
  )
  returning id into message_id;

  return message_id;
end;
$$;

revoke all on function public.send_delivery_message(uuid, text) from public;
grant execute on function public.send_delivery_message(uuid, text)
  to authenticated;

create or replace function public.update_development_location(
  p_request_id uuid,
  p_latitude double precision,
  p_longitude double precision,
  p_eta_minutes integer
)
returns public.current_delivery_locations
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  location public.current_delivery_locations;
begin
  if not exists (
    select 1
    from public.delivery_assignments assignment
    join public.delivery_requests request on request.id = assignment.request_id
    where assignment.request_id = p_request_id
      and assignment.carrier_id = current_user_id
      and request.state in ('in_transit', 'arriving')
  ) then
    raise exception 'Carrier location can only be shared during active transit';
  end if;

  insert into public.current_delivery_locations (
    request_id,
    carrier_id,
    latitude,
    longitude,
    eta_minutes,
    updated_at
  ) values (
    p_request_id,
    current_user_id,
    p_latitude,
    p_longitude,
    p_eta_minutes,
    now()
  )
  on conflict (request_id) do update
    set latitude = excluded.latitude,
        longitude = excluded.longitude,
        eta_minutes = excluded.eta_minutes,
        updated_at = now()
  returning * into location;

  return location;
end;
$$;

revoke all on function public.update_development_location(
  uuid, double precision, double precision, integer
) from public;
grant execute on function public.update_development_location(
  uuid, double precision, double precision, integer
) to authenticated;

create or replace function public.list_nearby_carrier_trips()
returns table (
  trip_id uuid,
  carrier_id uuid,
  carrier_name text,
  carrier_rating numeric,
  carrier_review_count bigint,
  origin_town text,
  origin_postcode text,
  destination_town text,
  destination_postcode text,
  departure_window_start timestamptz,
  expected_arrival_at timestamptz,
  vehicle_type public.vehicle_type,
  refrigerated boolean,
  available_weight_kg numeric,
  suggested_bounty_cents integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with reputation as (
    select
      review.reviewee_id,
      round(avg(review.overall_rating)::numeric, 1) as rating,
      count(*) as review_count
    from public.reviews review
    where review.subject_role = 'carrier'
      and review.publication_state = 'published'
    group by review.reviewee_id
  )
  select
    trip.id,
    trip.carrier_id,
    profile.full_name,
    reputation.rating,
    coalesce(reputation.review_count, 0),
    trip.origin_town,
    trip.origin_postcode,
    trip.destination_town,
    trip.destination_postcode,
    trip.departure_window_start,
    trip.expected_arrival_at,
    trip.vehicle_type,
    trip.refrigerated,
    trip.available_weight_kg,
    (2500 + round(trip.maximum_detour_km * 100)::integer)
  from public.planned_trips trip
  join public.profiles profile on profile.id = trip.carrier_id
  left join reputation on reputation.reviewee_id = trip.carrier_id
  where trip.departure_window_end >= now()
  order by trip.departure_window_start
  limit 12;
$$;

revoke all on function public.list_nearby_carrier_trips() from public;
grant execute on function public.list_nearby_carrier_trips() to authenticated;

create or replace function public.list_my_pending_offers()
returns table (
  offer_id uuid,
  request_id uuid,
  item_name text,
  pickup_town text,
  destination_town text,
  amount_cents integer,
  estimated_pickup_at timestamptz,
  estimated_delivery_at timestamptz,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    offer.id,
    request.id,
    item.name,
    request.pickup_town,
    request.destination_town,
    offer.amount_cents,
    offer.estimated_pickup_at,
    offer.estimated_delivery_at,
    offer.created_at
  from public.offers offer
  join public.delivery_requests request on request.id = offer.request_id
  left join lateral (
    select delivery_item.name
    from public.delivery_items delivery_item
    where delivery_item.request_id = request.id
    order by delivery_item.created_at
    limit 1
  ) item on true
  where offer.carrier_id = (select auth.uid())
    and offer.state = 'pending'
  order by offer.created_at desc;
$$;

revoke all on function public.list_my_pending_offers() from public;
grant execute on function public.list_my_pending_offers() to authenticated;

create or replace function public.withdraw_own_offer(
  p_offer_id uuid
)
returns public.offers
language plpgsql
security definer
set search_path = ''
as $$
declare
  withdrawn_offer public.offers;
begin
  update public.offers
     set state = 'withdrawn'
   where id = p_offer_id
     and carrier_id = (select auth.uid())
     and state = 'pending'
   returning * into withdrawn_offer;

  if withdrawn_offer.id is null then
    raise exception 'Pending offer not found';
  end if;

  return withdrawn_offer;
end;
$$;

revoke all on function public.withdraw_own_offer(uuid) from public;
grant execute on function public.withdraw_own_offer(uuid) to authenticated;

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
) values (
  'request-evidence',
  'request-evidence',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy request_evidence_insert_own
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'request-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy request_evidence_select_involved
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'request-evidence'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1
        from public.delivery_assignments assignment
        where assignment.request_id::text = (storage.foldername(name))[2]
          and assignment.carrier_id = (select auth.uid())
      )
    )
  );

create policy request_evidence_delete_own_draft
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'request-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1
      from public.delivery_requests request
      where request.id::text = (storage.foldername(name))[2]
        and request.customer_id = (select auth.uid())
        and request.state = 'draft'
    )
  );

create or replace function public.attach_request_photos(
  p_request_id uuid,
  p_paths text[]
)
returns public.delivery_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  path text;
  item public.delivery_items;
begin
  if coalesce(array_length(p_paths, 1), 0) > 5 then
    raise exception 'A request can include up to five photos';
  end if;

  foreach path in array coalesce(p_paths, '{}'::text[]) loop
    if path not like current_user_id::text || '/' || p_request_id::text || '/%' then
      raise exception 'Invalid request photo path';
    end if;
  end loop;

  update public.delivery_items delivery_item
     set photo_paths = p_paths
   where delivery_item.request_id = p_request_id
     and exists (
       select 1
       from public.delivery_requests request
       where request.id = p_request_id
         and request.customer_id = current_user_id
         and request.state = 'draft'
     )
   returning * into item;

  if item.id is null then
    raise exception 'Draft item not found';
  end if;

  return item;
end;
$$;

revoke all on function public.attach_request_photos(uuid, text[]) from public;
grant execute on function public.attach_request_photos(uuid, text[])
  to authenticated;
