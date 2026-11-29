-- Keep carrier focus preferences soft: rank the most relevant compatible jobs
-- first, while retaining every job that already passes the route constraints.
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
   and trip.departure_window_end >= request.earliest_pickup_at
   and trip.departure_window_start <= request.delivery_deadline_at
  join public.delivery_items item on item.request_id = request.id
  left join public.carrier_profiles carrier_profile
    on carrier_profile.carrier_id = trip.carrier_id
  where trip.id = p_trip_id
    and trip.carrier_id = (select auth.uid())
    and (
      (
        request.pickup_postcode = trip.origin_postcode
        and request.destination_postcode = trip.destination_postcode
      )
      or (
        trip.accepts_jobs_along_route
        and trip.route_flexibility <> 'direct'
        and exists (
          select 1
          from unnest(trip.corridor_towns) with ordinality as pickup_town(name, position)
          join unnest(trip.corridor_towns) with ordinality as dropoff_town(name, position)
            on dropoff_town.position >= pickup_town.position
          where lower(trim(pickup_town.name)) = lower(trim(request.pickup_town))
            and lower(trim(dropoff_town.name)) = lower(trim(request.destination_town))
        )
      )
    )
    and (item.approximate_weight_kg is null
      or item.approximate_weight_kg <= trip.available_weight_kg)
    and (not item.temperature_controlled or trip.refrigerated)
    and item.category = any(trip.accepted_categories)
    and (
      request.required_vehicle_type is null
      or request.required_vehicle_type = trip.vehicle_type
    )
  order by
    case
      when 'business' = any(coalesce(carrier_profile.focus_tags, array['flexible']::text[]))
        and exists (
          select 1 from public.business_profiles business
          where business.owner_id = request.customer_id
        ) then 0
      when 'tradie' = any(coalesce(carrier_profile.focus_tags, array['flexible']::text[]))
        and item.category = 'general' then 0
      when 'local' = any(coalesce(carrier_profile.focus_tags, array['flexible']::text[]))
        and request.pickup_postcode = trip.origin_postcode
        and request.destination_postcode = trip.destination_postcode then 0
      else 1
    end,
    request.earliest_pickup_at,
    request.created_at;
$$;

revoke all on function public.list_matching_requests(uuid) from public;
grant execute on function public.list_matching_requests(uuid) to authenticated;
