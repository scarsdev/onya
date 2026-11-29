-- Ordered intermediate stops for multi-stop deliveries. Pickup and final
-- destination remain on delivery_requests for backwards compatibility; this
-- table stores only the private waypoints between them.

create table public.delivery_route_waypoints (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.delivery_requests (id) on delete cascade,
  customer_id uuid not null references public.profiles (id),
  stop_order smallint not null check (stop_order between 1 and 5),
  address_line text not null check (char_length(address_line) between 5 and 200),
  town text not null check (char_length(town) between 2 and 100),
  postcode text not null check (postcode ~ '^[0-9]{4}$'),
  contact_name text not null check (char_length(contact_name) between 2 and 120),
  contact_phone text not null check (char_length(contact_phone) between 8 and 30),
  instructions text not null default '' check (char_length(instructions) <= 500),
  resolution_status text not null default 'pending'
    check (resolution_status in ('pending', 'ready', 'failed')),
  latitude double precision check (latitude is null or latitude between -90 and 90),
  longitude double precision check (longitude is null or longitude between -180 and 180),
  formatted_address text,
  place_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (request_id, stop_order),
  constraint ready_waypoint_is_complete check (
    resolution_status <> 'ready'
    or (latitude is not null and longitude is not null and place_id is not null)
  )
);

create index delivery_route_waypoints_customer_idx
  on public.delivery_route_waypoints (customer_id, request_id, stop_order);

create trigger delivery_route_waypoints_set_updated_at
before update on public.delivery_route_waypoints
for each row execute function public.set_updated_at();

alter table public.delivery_route_waypoints enable row level security;

revoke all on public.delivery_route_waypoints from anon, authenticated;
grant select on public.delivery_route_waypoints to authenticated;
grant select, insert, update, delete on public.delivery_route_waypoints to service_role;

create policy delivery_route_waypoints_select_customer
  on public.delivery_route_waypoints for select
  to authenticated
  using (customer_id = (select auth.uid()));

create policy delivery_route_waypoints_select_paid_assignment
  on public.delivery_route_waypoints for select
  to authenticated
  using ((select public.can_access_assigned_delivery_route(request_id)));

create policy delivery_route_waypoints_select_admin
  on public.delivery_route_waypoints for select
  to authenticated
  using ((select public.is_current_user_admin()));

create or replace function public.replace_owned_delivery_waypoints(
  p_request_id uuid,
  p_waypoints jsonb
)
returns setof public.delivery_route_waypoints
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  waypoint_count integer;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;
  if jsonb_typeof(coalesce(p_waypoints, '[]'::jsonb)) <> 'array' then
    raise exception 'Waypoints must be an array';
  end if;

  waypoint_count := jsonb_array_length(coalesce(p_waypoints, '[]'::jsonb));
  if waypoint_count > 5 then
    raise exception 'A delivery can include up to five intermediate stops';
  end if;

  perform 1
  from public.delivery_requests request
  where request.id = p_request_id
    and request.customer_id = current_user_id
    and request.state = 'draft'
  for update;
  if not found then
    raise exception 'Draft request not found or not owned by current user';
  end if;

  delete from public.delivery_route_waypoints waypoint
  where waypoint.request_id = p_request_id;

  insert into public.delivery_route_waypoints (
    request_id,
    customer_id,
    stop_order,
    address_line,
    town,
    postcode,
    contact_name,
    contact_phone,
    instructions
  )
  select
    p_request_id,
    current_user_id,
    item.ordinality::smallint,
    trim(item.value ->> 'addressLine'),
    trim(item.value ->> 'town'),
    trim(item.value ->> 'postcode'),
    trim(item.value ->> 'contactName'),
    trim(item.value ->> 'contactPhone'),
    trim(coalesce(item.value ->> 'instructions', ''))
  from jsonb_array_elements(coalesce(p_waypoints, '[]'::jsonb))
    with ordinality as item(value, ordinality);

  return query
  select waypoint.*
  from public.delivery_route_waypoints waypoint
  where waypoint.request_id = p_request_id
  order by waypoint.stop_order;
end;
$$;

revoke all on function public.replace_owned_delivery_waypoints(uuid, jsonb)
  from public;
grant execute on function public.replace_owned_delivery_waypoints(uuid, jsonb)
  to authenticated;

drop function if exists public.prepare_delivery_route_resolution(uuid);
create function public.prepare_delivery_route_resolution(
  p_request_id uuid
)
returns table (
  request_id uuid,
  customer_id uuid,
  pickup_address text,
  destination_address text,
  waypoints jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  return query
  select
    request.id,
    request.customer_id,
    concat_ws(', ',
      nullif(request.pickup_address ->> 'address_line', ''),
      request.pickup_town,
      request.pickup_postcode,
      'Australia'
    ),
    concat_ws(', ',
      nullif(request.destination_address ->> 'address_line', ''),
      request.destination_town,
      request.destination_postcode,
      'Australia'
    ),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', waypoint.id,
        'stopOrder', waypoint.stop_order,
        'address', concat_ws(', ',
          waypoint.address_line,
          waypoint.town,
          waypoint.postcode,
          'Australia'
        )
      ) order by waypoint.stop_order)
      from public.delivery_route_waypoints waypoint
      where waypoint.request_id = request.id
    ), '[]'::jsonb)
  from public.delivery_requests request
  where request.id = p_request_id
    and request.customer_id = current_user_id
    and request.state <> 'draft';

  if not found then
    raise exception 'Published request not found or not owned by current user';
  end if;
end;
$$;

revoke all on function public.prepare_delivery_route_resolution(uuid) from public;
grant execute on function public.prepare_delivery_route_resolution(uuid)
  to authenticated;
