alter table public.planned_trips
  add column if not exists accepts_jobs_along_route boolean not null default true,
  add column if not exists route_flexibility text not null default 'nearby'
    check (route_flexibility in ('direct', 'nearby', 'any_on_way')),
  add column if not exists corridor_towns text[] not null default '{}';

comment on column public.planned_trips.accepts_jobs_along_route is
  'Whether ONYA may match pickups and drop-offs between the trip endpoints.';
comment on column public.planned_trips.route_flexibility is
  'Driver-selected route tolerance: direct, nearby, or any_on_way.';
comment on column public.planned_trips.corridor_towns is
  'Ordered towns the carrier expects to pass, including the route endpoints.';

drop function if exists public.create_planned_trip(
  text, text, text, text, timestamptz, timestamptz, timestamptz,
  public.vehicle_type, numeric, boolean, numeric, public.item_category[]
);

create function public.create_planned_trip(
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
  p_accepted_categories public.item_category[],
  p_accepts_jobs_along_route boolean default true,
  p_route_flexibility text default 'nearby',
  p_corridor_towns text[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  trip_id uuid;
  route_towns text[];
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

  if p_route_flexibility not in ('direct', 'nearby', 'any_on_way') then
    raise exception 'Route flexibility is invalid';
  end if;

  select array_agg(town order by position)
    into route_towns
    from (
      select trim(value) as town, min(ordinality) as position
      from unnest(
        array[trim(p_origin_town)] ||
        coalesce(p_corridor_towns, '{}'::text[]) ||
        array[trim(p_destination_town)]
      ) with ordinality as listed(value, ordinality)
      where trim(value) <> ''
      group by lower(trim(value)), trim(value)
    ) ordered_towns;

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
    accepted_categories,
    accepts_jobs_along_route,
    route_flexibility,
    corridor_towns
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
    p_accepted_categories,
    p_accepts_jobs_along_route,
    p_route_flexibility,
    coalesce(route_towns, array[trim(p_origin_town), trim(p_destination_town)])
  )
  returning id into trip_id;

  return trip_id;
end;
$$;

revoke all on function public.create_planned_trip(
  text, text, text, text, timestamptz, timestamptz, timestamptz,
  public.vehicle_type, numeric, boolean, numeric, public.item_category[],
  boolean, text, text[]
) from public;
grant execute on function public.create_planned_trip(
  text, text, text, text, timestamptz, timestamptz, timestamptz,
  public.vehicle_type, numeric, boolean, numeric, public.item_category[],
  boolean, text, text[]
) to authenticated;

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
  order by request.earliest_pickup_at, request.created_at;
$$;

