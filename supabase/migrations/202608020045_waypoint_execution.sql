-- Auditable execution state for every intermediate stop. Route definition and
-- geocoding remain on delivery_route_waypoints; operational progress is kept
-- separately so dispatch and participants can follow the live run safely.

alter table public.delivery_evidence
  add column waypoint_id uuid references public.delivery_route_waypoints (id)
  on delete cascade;

alter table public.delivery_evidence
  drop constraint delivery_evidence_stage_check;
alter table public.delivery_evidence
  add constraint delivery_evidence_stage_check
  check (stage in ('pickup', 'waypoint', 'delivery'));

alter table public.delivery_evidence
  add constraint delivery_evidence_waypoint_stage_check check (
    (stage = 'waypoint' and waypoint_id is not null)
    or (stage <> 'waypoint' and waypoint_id is null)
  );

create index delivery_evidence_waypoint_captured_idx
  on public.delivery_evidence (waypoint_id, captured_at desc)
  where waypoint_id is not null;

create table public.delivery_waypoint_progress (
  waypoint_id uuid primary key
    references public.delivery_route_waypoints (id) on delete cascade,
  request_id uuid not null
    references public.delivery_requests (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'arrived', 'completed')),
  arrived_at timestamptz,
  completed_at timestamptz,
  arrival_latitude double precision
    check (arrival_latitude is null or arrival_latitude between -90 and 90),
  arrival_longitude double precision
    check (arrival_longitude is null or arrival_longitude between -180 and 180),
  arrival_accuracy_m numeric(8, 2)
    check (arrival_accuracy_m is null or arrival_accuracy_m >= 0),
  proof_evidence_id uuid references public.delivery_evidence (id),
  completion_note text
    check (completion_note is null or char_length(completion_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint delivery_waypoint_progress_timestamps_check check (
    (status = 'pending' and arrived_at is null and completed_at is null)
    or (status = 'arrived' and arrived_at is not null and completed_at is null)
    or (status = 'completed' and arrived_at is not null and completed_at is not null)
  ),
  constraint completed_waypoint_has_proof check (
    status <> 'completed' or proof_evidence_id is not null
  )
);

create index delivery_waypoint_progress_request_idx
  on public.delivery_waypoint_progress (request_id, status);

create trigger delivery_waypoint_progress_set_updated_at
before update on public.delivery_waypoint_progress
for each row execute function public.set_updated_at();

alter table public.delivery_waypoint_progress enable row level security;

revoke all on public.delivery_waypoint_progress from anon, authenticated;
grant select on public.delivery_waypoint_progress to authenticated;
grant select, insert, update, delete on public.delivery_waypoint_progress
  to service_role;

create policy delivery_waypoint_progress_select_participant
  on public.delivery_waypoint_progress for select
  to authenticated
  using ((select public.is_current_user_delivery_participant(request_id)));

create policy delivery_waypoint_progress_select_admin
  on public.delivery_waypoint_progress for select
  to authenticated
  using ((select public.is_current_user_admin()));

create or replace function public.create_delivery_waypoint_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.delivery_waypoint_progress (waypoint_id, request_id)
  values (new.id, new.request_id)
  on conflict (waypoint_id) do nothing;
  return new;
end;
$$;

create trigger delivery_route_waypoint_create_progress
after insert on public.delivery_route_waypoints
for each row execute function public.create_delivery_waypoint_progress();

insert into public.delivery_waypoint_progress (waypoint_id, request_id)
select waypoint.id, waypoint.request_id
from public.delivery_route_waypoints waypoint
on conflict (waypoint_id) do nothing;

create or replace function public.record_delivery_waypoint_photo(
  p_request_id uuid,
  p_waypoint_id uuid,
  p_storage_path text,
  p_note text default null
)
returns public.delivery_evidence
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  current_state public.delivery_state;
  evidence public.delivery_evidence;
begin
  select request.state
    into current_state
    from public.delivery_assignments assignment
    join public.delivery_requests request on request.id = assignment.request_id
    join public.delivery_route_waypoints waypoint
      on waypoint.request_id = request.id
     and waypoint.id = p_waypoint_id
   where assignment.request_id = p_request_id
     and assignment.carrier_id = current_user_id;

  if current_state is null then
    raise exception 'Only the assigned carrier can record stop proof';
  end if;
  if current_state <> 'in_transit' then
    raise exception 'Stop proof is available while the delivery is in transit';
  end if;
  if p_storage_path is null
     or p_storage_path not like
       current_user_id::text || '/' || p_request_id::text ||
       '/delivery/waypoint/' || p_waypoint_id::text || '/%' then
    raise exception 'Invalid stop proof path';
  end if;
  if not exists (
    select 1
    from storage.objects object
    where object.bucket_id = 'request-evidence'
      and object.name = p_storage_path
  ) then
    raise exception 'Uploaded stop proof was not found';
  end if;

  insert into public.delivery_evidence (
    request_id,
    uploader_id,
    stage,
    evidence_type,
    storage_path,
    note,
    waypoint_id
  ) values (
    p_request_id,
    current_user_id,
    'waypoint',
    'photo',
    p_storage_path,
    nullif(trim(p_note), ''),
    p_waypoint_id
  )
  returning * into evidence;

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
    'delivery_evidence_added',
    current_state,
    current_state,
    jsonb_build_object(
      'evidence_id', evidence.id,
      'stage', 'waypoint',
      'waypoint_id', p_waypoint_id,
      'evidence_type', 'photo'
    ),
    gen_random_uuid()
  );

  return evidence;
end;
$$;

revoke all on function public.record_delivery_waypoint_photo(
  uuid,
  uuid,
  text,
  text
) from public;
grant execute on function public.record_delivery_waypoint_photo(
  uuid,
  uuid,
  text,
  text
) to authenticated;

create or replace function public.advance_delivery_waypoint(
  p_request_id uuid,
  p_waypoint_id uuid,
  p_action text,
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_accuracy_m numeric default null,
  p_evidence_id uuid default null,
  p_note text default null
)
returns public.delivery_waypoint_progress
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  current_state public.delivery_state;
  target_waypoint public.delivery_route_waypoints;
  progress public.delivery_waypoint_progress;
begin
  select request.state
    into current_state
    from public.delivery_assignments assignment
    join public.delivery_requests request on request.id = assignment.request_id
   where assignment.request_id = p_request_id
     and assignment.carrier_id = current_user_id;

  if current_state is null then
    raise exception 'Only the assigned carrier can update stop progress';
  end if;
  if current_state <> 'in_transit' then
    raise exception 'Intermediate stops can be updated while the delivery is in transit';
  end if;

  perform progress_row.waypoint_id
  from public.delivery_waypoint_progress progress_row
  join public.delivery_route_waypoints waypoint
    on waypoint.id = progress_row.waypoint_id
  where progress_row.request_id = p_request_id
  order by waypoint.stop_order
  for update of progress_row;

  select waypoint.*
    into target_waypoint
    from public.delivery_route_waypoints waypoint
   where waypoint.id = p_waypoint_id
     and waypoint.request_id = p_request_id;
  if target_waypoint.id is null then
    raise exception 'Delivery stop was not found';
  end if;

  select progress_row.*
    into progress
    from public.delivery_waypoint_progress progress_row
   where progress_row.waypoint_id = p_waypoint_id;

  if exists (
    select 1
    from public.delivery_route_waypoints earlier_waypoint
    join public.delivery_waypoint_progress earlier_progress
      on earlier_progress.waypoint_id = earlier_waypoint.id
    where earlier_waypoint.request_id = p_request_id
      and earlier_waypoint.stop_order < target_waypoint.stop_order
      and earlier_progress.status <> 'completed'
  ) then
    raise exception 'Complete the earlier stop before continuing';
  end if;

  if p_action = 'mark_arrived' then
    if progress.status <> 'pending' then
      raise exception 'Arrival has already been recorded for this stop';
    end if;
    if (p_latitude is null) <> (p_longitude is null) then
      raise exception 'Arrival latitude and longitude must be supplied together';
    end if;

    update public.delivery_waypoint_progress
       set status = 'arrived',
           arrived_at = now(),
           arrival_latitude = p_latitude,
           arrival_longitude = p_longitude,
           arrival_accuracy_m = p_accuracy_m
     where waypoint_id = p_waypoint_id
     returning * into progress;
  elsif p_action = 'complete' then
    if progress.status <> 'arrived' then
      raise exception 'Record arrival before completing this stop';
    end if;
    if not exists (
      select 1
      from public.delivery_evidence evidence
      where evidence.id = p_evidence_id
        and evidence.request_id = p_request_id
        and evidence.waypoint_id = p_waypoint_id
        and evidence.uploader_id = current_user_id
        and evidence.stage = 'waypoint'
        and evidence.evidence_type = 'photo'
    ) then
      raise exception 'A proof photo is required to complete this stop';
    end if;

    update public.delivery_waypoint_progress
       set status = 'completed',
           completed_at = now(),
           proof_evidence_id = p_evidence_id,
           completion_note = nullif(trim(p_note), '')
     where waypoint_id = p_waypoint_id
     returning * into progress;
  else
    raise exception 'Unknown stop action';
  end if;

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
    case when p_action = 'mark_arrived'
      then 'waypoint_arrived'
      else 'waypoint_completed'
    end,
    current_state,
    current_state,
    jsonb_build_object(
      'waypoint_id', p_waypoint_id,
      'stop_order', target_waypoint.stop_order,
      'action', p_action,
      'proof_evidence_id', p_evidence_id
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
    case when p_action = 'mark_arrived'
      then format('The carrier arrived at stop %s in %s.',
        target_waypoint.stop_order, target_waypoint.town)
      else format('Stop %s in %s was completed with photo proof.',
        target_waypoint.stop_order, target_waypoint.town)
    end
  );

  return progress;
end;
$$;

revoke all on function public.advance_delivery_waypoint(
  uuid,
  uuid,
  text,
  double precision,
  double precision,
  numeric,
  uuid,
  text
) from public;
grant execute on function public.advance_delivery_waypoint(
  uuid,
  uuid,
  text,
  double precision,
  double precision,
  numeric,
  uuid,
  text
) to authenticated;

create or replace function public.require_completed_waypoints_before_arrival()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.state = 'in_transit' and new.state = 'arriving' and exists (
    select 1
    from public.delivery_route_waypoints waypoint
    left join public.delivery_waypoint_progress progress
      on progress.waypoint_id = waypoint.id
    where waypoint.request_id = new.id
      and coalesce(progress.status, 'pending') <> 'completed'
  ) then
    raise exception 'Complete every intermediate stop before marking final arrival';
  end if;
  return new;
end;
$$;

create trigger delivery_requests_require_completed_waypoints
before update of state on public.delivery_requests
for each row execute function public.require_completed_waypoints_before_arrival();
