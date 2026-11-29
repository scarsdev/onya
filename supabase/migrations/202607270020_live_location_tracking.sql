-- Real device location tracking for active deliveries.
-- Current position remains fast to read, while a lower-frequency history is
-- retained for support and dispute review.

alter table public.current_delivery_locations
  add column if not exists accuracy_m double precision
    check (accuracy_m is null or accuracy_m >= 0),
  add column if not exists heading_degrees double precision
    check (
      heading_degrees is null
      or (heading_degrees >= 0 and heading_degrees <= 360)
    ),
  add column if not exists speed_mps double precision
    check (speed_mps is null or speed_mps >= 0),
  add column if not exists captured_at timestamptz not null default now();

create table public.delivery_location_history (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null
    references public.delivery_requests (id) on delete cascade,
  carrier_id uuid not null references public.profiles (id),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m double precision check (accuracy_m is null or accuracy_m >= 0),
  heading_degrees double precision
    check (
      heading_degrees is null
      or (heading_degrees >= 0 and heading_degrees <= 360)
    ),
  speed_mps double precision check (speed_mps is null or speed_mps >= 0),
  captured_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index delivery_location_history_request_captured_idx
  on public.delivery_location_history (request_id, captured_at desc);

alter table public.delivery_location_history enable row level security;

grant select on public.delivery_location_history to authenticated;
revoke insert, update, delete on public.delivery_location_history
  from authenticated;

create policy delivery_location_history_select_involved
  on public.delivery_location_history for select
  to authenticated
  using (
    exists (
      select 1
      from public.delivery_assignments assignment
      where assignment.request_id = delivery_location_history.request_id
        and (
          assignment.customer_id = (select auth.uid())
          or assignment.carrier_id = (select auth.uid())
        )
    )
  );

create policy delivery_location_history_select_admin
  on public.delivery_location_history for select
  to authenticated
  using ((select public.is_current_user_admin()));

create or replace function public.update_delivery_location(
  p_request_id uuid,
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_m double precision default null,
  p_heading_degrees double precision default null,
  p_speed_mps double precision default null,
  p_captured_at timestamptz default now()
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
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_latitude not between -90 and 90
    or p_longitude not between -180 and 180 then
    raise exception 'Location coordinates are invalid';
  end if;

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
    accuracy_m,
    heading_degrees,
    speed_mps,
    captured_at,
    updated_at
  ) values (
    p_request_id,
    current_user_id,
    p_latitude,
    p_longitude,
    null,
    greatest(p_accuracy_m, 0),
    case
      when p_heading_degrees between 0 and 360 then p_heading_degrees
      else null
    end,
    greatest(p_speed_mps, 0),
    p_captured_at,
    now()
  )
  on conflict (request_id) do update
    set carrier_id = excluded.carrier_id,
        latitude = excluded.latitude,
        longitude = excluded.longitude,
        accuracy_m = excluded.accuracy_m,
        heading_degrees = excluded.heading_degrees,
        speed_mps = excluded.speed_mps,
        captured_at = excluded.captured_at,
        updated_at = now()
    where current_delivery_locations.captured_at <= excluded.captured_at;

  if not exists (
    select 1
    from public.delivery_location_history history
    where history.request_id = p_request_id
      and history.captured_at > p_captured_at - interval '2 minutes'
      and history.captured_at <= p_captured_at
  ) then
    insert into public.delivery_location_history (
      request_id,
      carrier_id,
      latitude,
      longitude,
      accuracy_m,
      heading_degrees,
      speed_mps,
      captured_at
    ) values (
      p_request_id,
      current_user_id,
      p_latitude,
      p_longitude,
      greatest(p_accuracy_m, 0),
      case
        when p_heading_degrees between 0 and 360 then p_heading_degrees
        else null
      end,
      greatest(p_speed_mps, 0),
      p_captured_at
    );
  end if;

  select *
    into location
    from public.current_delivery_locations current_location
   where current_location.request_id = p_request_id;

  return location;
end;
$$;

revoke all on function public.update_delivery_location(
  uuid,
  double precision,
  double precision,
  double precision,
  double precision,
  double precision,
  timestamptz
) from public;
grant execute on function public.update_delivery_location(
  uuid,
  double precision,
  double precision,
  double precision,
  double precision,
  double precision,
  timestamptz
) to authenticated;

create or replace function public.stop_delivery_location_after_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.state in ('in_transit', 'arriving')
    and new.state not in ('in_transit', 'arriving') then
    delete from public.current_delivery_locations
     where request_id = new.id;
  end if;
  return new;
end;
$$;

create trigger delivery_requests_stop_location
after update of state on public.delivery_requests
for each row execute function public.stop_delivery_location_after_state();

do $$
begin
  alter publication supabase_realtime
    add table public.current_delivery_locations;
exception
  when duplicate_object then null;
end
$$;
