-- Private geocoded endpoints and provider route summaries. These values are
-- intentionally separate from marketplace request rows so exact coordinates
-- never become part of an open-job payload.

create table public.delivery_route_geometry (
  request_id uuid primary key
    references public.delivery_requests (id) on delete cascade,
  customer_id uuid not null references public.profiles (id),
  resolution_status text not null default 'pending'
    check (resolution_status in ('pending', 'ready', 'failed', 'unconfigured')),
  provider text not null default 'google'
    check (provider in ('google', 'development')),
  pickup_latitude double precision
    check (pickup_latitude is null or pickup_latitude between -90 and 90),
  pickup_longitude double precision
    check (pickup_longitude is null or pickup_longitude between -180 and 180),
  pickup_formatted_address text,
  pickup_place_id text,
  destination_latitude double precision
    check (destination_latitude is null or destination_latitude between -90 and 90),
  destination_longitude double precision
    check (destination_longitude is null or destination_longitude between -180 and 180),
  destination_formatted_address text,
  destination_place_id text,
  distance_meters integer check (distance_meters is null or distance_meters >= 0),
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  encoded_polyline text,
  provider_error_code text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ready_route_is_complete check (
    resolution_status <> 'ready'
    or (
      pickup_latitude is not null
      and pickup_longitude is not null
      and destination_latitude is not null
      and destination_longitude is not null
      and distance_meters is not null
      and duration_seconds is not null
    )
  )
);

create index delivery_route_geometry_customer_idx
  on public.delivery_route_geometry (customer_id, updated_at desc);

create trigger delivery_route_geometry_set_updated_at
before update on public.delivery_route_geometry
for each row execute function public.set_updated_at();

alter table public.delivery_route_geometry enable row level security;

revoke all on public.delivery_route_geometry from anon, authenticated;
grant select on public.delivery_route_geometry to authenticated;

create policy delivery_route_geometry_select_customer
  on public.delivery_route_geometry for select
  to authenticated
  using (customer_id = (select auth.uid()));

create policy delivery_route_geometry_select_paid_assignment
  on public.delivery_route_geometry for select
  to authenticated
  using (
    exists (
      select 1
      from public.delivery_assignments assignment
      join public.delivery_requests request
        on request.id = assignment.request_id
      where assignment.request_id = delivery_route_geometry.request_id
        and assignment.carrier_id = (select auth.uid())
        and request.state in (
          'accepted',
          'ready_for_pickup',
          'collected',
          'in_transit',
          'arriving',
          'delivered_pending_confirmation',
          'completed',
          'disputed'
        )
    )
  );

create policy delivery_route_geometry_select_admin
  on public.delivery_route_geometry for select
  to authenticated
  using ((select public.is_current_user_admin()));

-- Edge Functions call this with the user's JWT. It is the only authenticated
-- path that reveals both private address strings for provider resolution.
create or replace function public.prepare_delivery_route_resolution(
  p_request_id uuid
)
returns table (
  request_id uuid,
  customer_id uuid,
  pickup_address text,
  destination_address text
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
    )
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

