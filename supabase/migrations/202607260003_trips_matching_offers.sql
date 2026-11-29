drop function if exists public.publish_owned_request(
  uuid, text, text, text, text, timestamptz, timestamptz, integer,
  public.vehicle_type, boolean
);

create or replace function public.publish_owned_request(
  p_request_id uuid,
  p_pickup_town text,
  p_pickup_postcode text,
  p_pickup_address_line text,
  p_pickup_contact_name text,
  p_pickup_contact_phone text,
  p_destination_town text,
  p_destination_postcode text,
  p_destination_address_line text,
  p_destination_contact_name text,
  p_destination_contact_phone text,
  p_earliest_pickup_at timestamptz,
  p_delivery_deadline_at timestamptz,
  p_bounty_cents integer,
  p_required_vehicle_type public.vehicle_type,
  p_declaration_accepted boolean
)
returns public.delivery_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  updated_request public.delivery_requests;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not p_declaration_accepted then
    raise exception 'Contents declaration must be accepted';
  end if;

  if p_delivery_deadline_at <= p_earliest_pickup_at then
    raise exception 'Delivery deadline must be after pickup';
  end if;

  if char_length(trim(p_pickup_address_line)) < 5
    or char_length(trim(p_destination_address_line)) < 5 then
    raise exception 'Exact pickup and destination addresses are required';
  end if;

  if not exists (
    select 1
      from public.delivery_items item
     where item.request_id = p_request_id
  ) then
    raise exception 'At least one item is required';
  end if;

  update public.delivery_requests
     set pickup_town = trim(p_pickup_town),
         pickup_postcode = trim(p_pickup_postcode),
         pickup_address = jsonb_build_object('address_line', trim(p_pickup_address_line)),
         pickup_contact = jsonb_build_object(
           'name', trim(p_pickup_contact_name),
           'phone', trim(p_pickup_contact_phone)
         ),
         destination_town = trim(p_destination_town),
         destination_postcode = trim(p_destination_postcode),
         destination_address = jsonb_build_object(
           'address_line', trim(p_destination_address_line)
         ),
         destination_contact = jsonb_build_object(
           'name', trim(p_destination_contact_name),
           'phone', trim(p_destination_contact_phone)
         ),
         earliest_pickup_at = p_earliest_pickup_at,
         delivery_deadline_at = p_delivery_deadline_at,
         proposed_bounty_cents = p_bounty_cents,
         required_vehicle_type = p_required_vehicle_type,
         declaration_accepted_at = now()
   where id = p_request_id
     and customer_id = current_user_id
     and state = 'draft'
   returning * into updated_request;

  if updated_request.id is null then
    raise exception 'Draft request not found';
  end if;

  return public.transition_owned_request(
    p_request_id,
    'open',
    jsonb_build_object('source', 'customer_publish'),
    gen_random_uuid()
  );
end;
$$;

create or replace function public.create_planned_trip(
  p_origin_town text,
  p_origin_postcode text,
  p_destination_town text,
  p_destination_postcode text,
  p_departure_window_start timestamptz,
  p_departure_window_end timestamptz,
  p_expected_arrival_at timestamptz,
  p_vehicle_type public.vehicle_type,
  p_available_weight_kg numeric,
  p_refrigerated boolean,
  p_maximum_detour_km numeric,
  p_accepted_categories public.item_category[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  trip_id uuid;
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

  if p_departure_window_end < p_departure_window_start
    or p_expected_arrival_at < p_departure_window_start then
    raise exception 'Trip timing is invalid';
  end if;

  insert into public.planned_trips (
    carrier_id,
    origin_town,
    origin_postcode,
    destination_town,
    destination_postcode,
    departure_window_start,
    departure_window_end,
    expected_arrival_at,
    vehicle_type,
    available_weight_kg,
    cargo_space,
    refrigerated,
    insulated,
    maximum_detour_km,
    accepted_categories
  ) values (
    current_user_id,
    trim(p_origin_town),
    trim(p_origin_postcode),
    trim(p_destination_town),
    trim(p_destination_postcode),
    p_departure_window_start,
    p_departure_window_end,
    p_expected_arrival_at,
    p_vehicle_type,
    p_available_weight_kg,
    'medium',
    p_refrigerated,
    p_refrigerated,
    p_maximum_detour_km,
    p_accepted_categories
  )
  returning id into trip_id;

  return trip_id;
end;
$$;

create or replace function public.list_matching_requests(p_trip_id uuid)
returns table (
  request_id uuid,
  item_name text,
  item_category public.item_category,
  pickup_town text,
  pickup_postcode text,
  destination_town text,
  destination_postcode text,
  earliest_pickup_at timestamptz,
  delivery_deadline_at timestamptz,
  proposed_bounty_cents integer,
  approximate_weight_kg numeric,
  temperature_controlled boolean,
  minimum_temperature_c numeric,
  maximum_temperature_c numeric,
  required_vehicle_type public.vehicle_type
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    request.id,
    item.name,
    item.category,
    request.pickup_town,
    request.pickup_postcode,
    request.destination_town,
    request.destination_postcode,
    request.earliest_pickup_at,
    request.delivery_deadline_at,
    request.proposed_bounty_cents,
    item.approximate_weight_kg,
    item.temperature_controlled,
    item.minimum_temperature_c,
    item.maximum_temperature_c,
    request.required_vehicle_type
  from public.planned_trips trip
  join public.delivery_requests request
    on request.state = 'open'
   and request.allow_offers
   and request.pickup_postcode = trip.origin_postcode
   and request.destination_postcode = trip.destination_postcode
   and trip.departure_window_end >= request.earliest_pickup_at
   and trip.departure_window_start <= request.delivery_deadline_at
  join public.delivery_items item on item.request_id = request.id
  where trip.id = p_trip_id
    and trip.carrier_id = (select auth.uid())
    and (item.approximate_weight_kg is null
      or item.approximate_weight_kg <= trip.available_weight_kg)
    and (not item.temperature_controlled or trip.refrigerated)
    and item.category = any(trip.accepted_categories)
    and (
      request.required_vehicle_type is null
      or request.required_vehicle_type = trip.vehicle_type
    )
  order by request.earliest_pickup_at, request.created_at;
$$;

create or replace function public.submit_offer(
  p_request_id uuid,
  p_trip_id uuid,
  p_amount_cents integer,
  p_message text,
  p_estimated_pickup_at timestamptz,
  p_estimated_delivery_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  offer_id uuid;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_amount_cents < 1000 then
    raise exception 'Offer must be at least $10';
  end if;

  if p_estimated_delivery_at <= p_estimated_pickup_at then
    raise exception 'Estimated delivery must follow pickup';
  end if;

  if not exists (
    select 1
      from public.list_matching_requests(p_trip_id) match
     where match.request_id = p_request_id
  ) then
    raise exception 'Request is not compatible with this trip';
  end if;

  insert into public.offers (
    request_id,
    carrier_id,
    planned_trip_id,
    amount_cents,
    message,
    estimated_pickup_at,
    estimated_delivery_at,
    state
  ) values (
    p_request_id,
    current_user_id,
    p_trip_id,
    p_amount_cents,
    nullif(trim(p_message), ''),
    p_estimated_pickup_at,
    p_estimated_delivery_at,
    'pending'
  )
  on conflict (request_id, carrier_id) do update
    set planned_trip_id = excluded.planned_trip_id,
        amount_cents = excluded.amount_cents,
        message = excluded.message,
        estimated_pickup_at = excluded.estimated_pickup_at,
        estimated_delivery_at = excluded.estimated_delivery_at,
        state = 'pending'
    where public.offers.state in ('pending', 'withdrawn', 'declined')
  returning id into offer_id;

  if offer_id is null then
    raise exception 'Accepted offers cannot be changed';
  end if;

  return offer_id;
end;
$$;

create or replace function public.list_owned_request_offers(p_request_id uuid)
returns table (
  offer_id uuid,
  carrier_id uuid,
  carrier_name text,
  amount_cents integer,
  message text,
  estimated_pickup_at timestamptz,
  estimated_delivery_at timestamptz,
  offer_state public.offer_state,
  trip_origin_town text,
  trip_destination_town text,
  vehicle_type public.vehicle_type,
  refrigerated boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    offer.id,
    offer.carrier_id,
    profile.full_name,
    offer.amount_cents,
    offer.message,
    offer.estimated_pickup_at,
    offer.estimated_delivery_at,
    offer.state,
    trip.origin_town,
    trip.destination_town,
    trip.vehicle_type,
    trip.refrigerated
  from public.delivery_requests request
  join public.offers offer on offer.request_id = request.id
  join public.profiles profile on profile.id = offer.carrier_id
  left join public.planned_trips trip on trip.id = offer.planned_trip_id
  where request.id = p_request_id
    and request.customer_id = (select auth.uid())
  order by offer.amount_cents, offer.created_at;
$$;

create or replace function public.select_owned_request_offer(
  p_request_id uuid,
  p_offer_id uuid
)
returns public.delivery_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  selected_offer public.offers;
  updated_request public.delivery_requests;
begin
  select offer.*
    into selected_offer
    from public.offers offer
    join public.delivery_requests request on request.id = offer.request_id
   where offer.id = p_offer_id
     and offer.request_id = p_request_id
     and offer.state = 'pending'
     and request.customer_id = current_user_id
     and request.state = 'open'
   for update of offer;

  if selected_offer.id is null then
    raise exception 'Offer is not available';
  end if;

  update public.offers
     set state = (
       case when id = p_offer_id then 'accepted' else 'declined' end
     )::public.offer_state
   where request_id = p_request_id
     and state = 'pending';

  updated_request := public.transition_owned_request(
    p_request_id,
    'offer_selected',
    jsonb_build_object(
      'source', 'customer_offer_selection',
      'offer_id', p_offer_id,
      'carrier_id', selected_offer.carrier_id
    ),
    gen_random_uuid()
  );

  return updated_request;
end;
$$;

revoke all on function public.publish_owned_request(
  uuid, text, text, text, text, text, text, text, text, text, text,
  timestamptz, timestamptz, integer, public.vehicle_type, boolean
) from public;
grant execute on function public.publish_owned_request(
  uuid, text, text, text, text, text, text, text, text, text, text,
  timestamptz, timestamptz, integer, public.vehicle_type, boolean
) to authenticated;

revoke all on function public.create_planned_trip(
  text, text, text, text, timestamptz, timestamptz, timestamptz,
  public.vehicle_type, numeric, boolean, numeric, public.item_category[]
) from public;
grant execute on function public.create_planned_trip(
  text, text, text, text, timestamptz, timestamptz, timestamptz,
  public.vehicle_type, numeric, boolean, numeric, public.item_category[]
) to authenticated;

revoke all on function public.list_matching_requests(uuid) from public;
grant execute on function public.list_matching_requests(uuid) to authenticated;
revoke all on function public.submit_offer(
  uuid, uuid, integer, text, timestamptz, timestamptz
) from public;
grant execute on function public.submit_offer(
  uuid, uuid, integer, text, timestamptz, timestamptz
) to authenticated;
revoke all on function public.list_owned_request_offers(uuid) from public;
grant execute on function public.list_owned_request_offers(uuid) to authenticated;
revoke all on function public.select_owned_request_offer(uuid, uuid) from public;
grant execute on function public.select_owned_request_offer(uuid, uuid)
  to authenticated;

revoke insert, update, delete on public.planned_trips from authenticated;
revoke insert, update on public.offers from authenticated;

drop policy if exists items_select_for_owned_request on public.delivery_items;
create policy items_select_for_involved_request
  on public.delivery_items for select
  to authenticated
  using (
    exists (
      select 1
        from public.delivery_requests request
       where request.id = delivery_items.request_id
         and request.customer_id = (select auth.uid())
    )
    or exists (
      select 1
        from public.offers offer
       where offer.request_id = delivery_items.request_id
         and offer.carrier_id = (select auth.uid())
    )
  );

drop policy if exists events_select_for_owned_request on public.delivery_events;
create policy events_select_for_involved_request
  on public.delivery_events for select
  to authenticated
  using (
    exists (
      select 1
        from public.delivery_requests request
       where request.id = delivery_events.request_id
         and request.customer_id = (select auth.uid())
    )
    or exists (
      select 1
        from public.offers offer
       where offer.request_id = delivery_events.request_id
         and offer.carrier_id = (select auth.uid())
         and offer.state = 'accepted'
    )
  );
