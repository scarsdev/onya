-- Live, auditable stop intelligence derived from the carrier's private
-- location signal. This intentionally uses a conservative regional estimate
-- so the MVP remains useful before traffic-aware routing is enabled.

alter table public.delivery_waypoint_progress
  add column planned_arrival_at timestamptz,
  add column predicted_arrival_at timestamptz,
  add column eta_minutes integer
    check (eta_minutes is null or eta_minutes between 0 and 1440),
  add column distance_meters integer
    check (distance_meters is null or distance_meters >= 0),
  add column proximity_status text not null default 'unknown'
    check (proximity_status in ('unknown', 'en_route', 'nearby', 'at_stop')),
  add column late_minutes integer not null default 0
    check (late_minutes >= 0),
  add column intelligence_updated_at timestamptz;

create index delivery_waypoint_progress_live_plan_idx
  on public.delivery_waypoint_progress (
    request_id,
    status,
    planned_arrival_at
  );

create or replace function public.schedule_delivery_waypoint_plan(
  p_request_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  schedule_start timestamptz;
  schedule_finish timestamptz;
  stop_count integer;
begin
  select
    coalesce(offer.estimated_pickup_at, assignment.assigned_at),
    coalesce(
      offer.estimated_delivery_at,
      request.delivery_deadline_at,
      coalesce(offer.estimated_pickup_at, assignment.assigned_at)
        + interval '90 minutes'
    )
    into schedule_start, schedule_finish
    from public.delivery_assignments assignment
    join public.offers offer on offer.id = assignment.offer_id
    join public.delivery_requests request on request.id = assignment.request_id
   where assignment.request_id = p_request_id;

  if schedule_start is null then
    return;
  end if;

  select count(*)::integer
    into stop_count
    from public.delivery_route_waypoints waypoint
   where waypoint.request_id = p_request_id;

  if stop_count = 0 then
    return;
  end if;

  if schedule_finish <= schedule_start then
    schedule_finish := schedule_start
      + make_interval(mins => (stop_count + 1) * 30);
  end if;

  update public.delivery_waypoint_progress progress
     set planned_arrival_at = schedule_start
       + ((schedule_finish - schedule_start)
          * (waypoint.stop_order::double precision / (stop_count + 1))),
         updated_at = now()
    from public.delivery_route_waypoints waypoint
   where waypoint.id = progress.waypoint_id
     and waypoint.request_id = p_request_id;
end;
$$;

revoke all on function public.schedule_delivery_waypoint_plan(uuid)
  from public;

create or replace function public.refresh_delivery_waypoint_intelligence(
  p_request_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_location public.current_delivery_locations%rowtype;
  active_stop record;
  final_route public.delivery_route_geometry%rowtype;
  target_latitude double precision;
  target_longitude double precision;
  route_distance_meters integer;
  estimated_minutes integer;
  effective_speed_mps double precision;
  arrival_radius_meters double precision;
  next_proximity text;
  next_prediction timestamptz;
  next_late_minutes integer;
begin
  select location.*
    into current_location
    from public.current_delivery_locations location
   where location.request_id = p_request_id;

  select
    waypoint.id,
    waypoint.latitude,
    waypoint.longitude,
    progress.planned_arrival_at
    into active_stop
    from public.delivery_route_waypoints waypoint
    join public.delivery_waypoint_progress progress
      on progress.waypoint_id = waypoint.id
   where waypoint.request_id = p_request_id
     and progress.status <> 'completed'
   order by waypoint.stop_order
   limit 1;

  if active_stop.id is not null then
    if current_location.request_id is null
       or active_stop.latitude is null
       or active_stop.longitude is null then
      update public.delivery_waypoint_progress
         set predicted_arrival_at = null,
             eta_minutes = null,
             distance_meters = null,
             proximity_status = 'unknown',
             late_minutes = 0,
             intelligence_updated_at = now()
       where waypoint_id = active_stop.id;
      return;
    end if;

    target_latitude := active_stop.latitude;
    target_longitude := active_stop.longitude;
  else
    select geometry.*
      into final_route
      from public.delivery_route_geometry geometry
     where geometry.request_id = p_request_id
       and geometry.resolution_status = 'ready';

    if current_location.request_id is null
       or final_route.request_id is null
       or final_route.destination_latitude is null
       or final_route.destination_longitude is null then
      update public.current_delivery_locations
         set eta_minutes = null
       where request_id = p_request_id;
      return;
    end if;

    target_latitude := final_route.destination_latitude;
    target_longitude := final_route.destination_longitude;
  end if;

  route_distance_meters := ceil(
    1.18 * 6371000 * 2 * asin(sqrt(least(1, greatest(0,
      power(sin(radians(target_latitude - current_location.latitude) / 2), 2)
      + cos(radians(current_location.latitude))
        * cos(radians(target_latitude))
        * power(
          sin(radians(target_longitude - current_location.longitude) / 2),
          2
        )
    ))))
  )::integer;

  effective_speed_mps := case
    when current_location.speed_mps is not null
      and current_location.speed_mps >= 2
      then least(33.3, greatest(6.9, current_location.speed_mps))
    else 13.9
  end;
  estimated_minutes := greatest(
    1,
    ceil(route_distance_meters / effective_speed_mps / 60)::integer
  );

  update public.current_delivery_locations
     set eta_minutes = estimated_minutes
   where request_id = p_request_id;

  if active_stop.id is null then
    return;
  end if;

  arrival_radius_meters := greatest(
    125,
    coalesce(current_location.accuracy_m, 0) + 75
  );
  next_proximity := case
    when route_distance_meters <= arrival_radius_meters then 'at_stop'
    when route_distance_meters <= 1000 then 'nearby'
    else 'en_route'
  end;
  next_prediction := now() + make_interval(mins => estimated_minutes);
  next_late_minutes := case
    when active_stop.planned_arrival_at is null then 0
    else greatest(
      0,
      ceil(extract(epoch from (
        next_prediction - active_stop.planned_arrival_at
      )) / 60)::integer
    )
  end;

  update public.delivery_waypoint_progress
     set predicted_arrival_at = next_prediction,
         eta_minutes = estimated_minutes,
         distance_meters = route_distance_meters,
         proximity_status = next_proximity,
         late_minutes = next_late_minutes,
         intelligence_updated_at = now()
   where waypoint_id = active_stop.id;
end;
$$;

revoke all on function public.refresh_delivery_waypoint_intelligence(uuid)
  from public;

create or replace function public.schedule_delivery_waypoint_plan_from_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.schedule_delivery_waypoint_plan(new.request_id);
  return new;
end;
$$;

create trigger delivery_assignment_schedule_waypoints
after insert or update of offer_id on public.delivery_assignments
for each row execute function public.schedule_delivery_waypoint_plan_from_assignment();

create or replace function public.refresh_waypoint_intelligence_from_location()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.refresh_delivery_waypoint_intelligence(new.request_id);
  return new;
end;
$$;

create trigger current_delivery_location_refresh_waypoint_intelligence
after insert or update of latitude, longitude, accuracy_m, speed_mps, captured_at
on public.current_delivery_locations
for each row execute function public.refresh_waypoint_intelligence_from_location();

create or replace function public.refresh_waypoint_intelligence_after_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status is distinct from new.status then
    perform public.refresh_delivery_waypoint_intelligence(new.request_id);
  end if;
  return new;
end;
$$;

create trigger delivery_waypoint_progress_refresh_intelligence
after update of status on public.delivery_waypoint_progress
for each row execute function public.refresh_waypoint_intelligence_after_progress();

do $$
begin
  alter publication supabase_realtime
    add table public.delivery_waypoint_progress;
exception
  when duplicate_object then null;
end
$$;

do $$
declare
  request_record record;
begin
  for request_record in
    select distinct progress.request_id
    from public.delivery_waypoint_progress progress
  loop
    perform public.schedule_delivery_waypoint_plan(request_record.request_id);
    perform public.refresh_delivery_waypoint_intelligence(request_record.request_id);
  end loop;
end
$$;
