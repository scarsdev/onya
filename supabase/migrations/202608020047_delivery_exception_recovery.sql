-- Proactive stop alerts and operator-controlled recovery. Exceptions are
-- durable, participant-visible records; reassignment stays restricted to
-- administrators and verified carriers who already offered on the request.

alter table public.notifications
  drop constraint notifications_notification_type_check;

alter table public.notifications
  add constraint notifications_notification_type_check check (
    notification_type in (
      'matching_trip',
      'new_offer',
      'offer_accepted',
      'payment_required',
      'collection_reminder',
      'item_collected',
      'carrier_approaching',
      'delivery_completed',
      'review_available',
      'dispute_update',
      'verification_update',
      'payment_update',
      'business_run_ready',
      'delivery_message',
      'stop_nearby',
      'stop_late',
      'delivery_reassigned',
      'system'
    )
  );

create table public.delivery_exceptions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null
    references public.delivery_requests (id) on delete cascade,
  waypoint_id uuid
    references public.delivery_route_waypoints (id) on delete cascade,
  exception_type text not null check (
    exception_type in ('late_stop', 'stale_location', 'carrier_unavailable')
  ),
  status text not null default 'open' check (
    status in ('open', 'acknowledged', 'resolved')
  ),
  severity text not null default 'warning' check (
    severity in ('warning', 'critical')
  ),
  summary text not null check (char_length(trim(summary)) between 1 and 120),
  detail text not null check (char_length(trim(detail)) between 1 and 500),
  detected_at timestamptz not null default now(),
  acknowledged_by uuid references public.profiles (id),
  acknowledged_at timestamptz,
  resolved_by uuid references public.profiles (id),
  resolved_at timestamptz,
  updated_at timestamptz not null default now()
);

create index delivery_exceptions_request_status_idx
  on public.delivery_exceptions (request_id, status, detected_at desc);
create index delivery_exceptions_open_type_idx
  on public.delivery_exceptions (exception_type, detected_at desc)
  where status in ('open', 'acknowledged');
create unique index delivery_exceptions_active_waypoint_idx
  on public.delivery_exceptions (
    request_id,
    exception_type,
    coalesce(waypoint_id, '00000000-0000-0000-0000-000000000000'::uuid)
  )
  where status in ('open', 'acknowledged');

create trigger delivery_exceptions_set_updated_at
before update on public.delivery_exceptions
for each row execute function public.set_updated_at();

alter table public.delivery_exceptions enable row level security;

revoke all on public.delivery_exceptions from anon, authenticated;
grant select on public.delivery_exceptions to authenticated;

create policy delivery_exceptions_select_involved
  on public.delivery_exceptions for select
  to authenticated
  using (
    (select public.is_current_user_admin())
    or exists (
      select 1
      from public.delivery_assignments assignment
      where assignment.request_id = delivery_exceptions.request_id
        and (
          assignment.customer_id = (select auth.uid())
          or assignment.carrier_id = (select auth.uid())
        )
    )
  );

alter table public.admin_delivery_actions
  drop constraint admin_delivery_actions_action_type_check;

alter table public.admin_delivery_actions
  add constraint admin_delivery_actions_action_type_check check (
    action_type in (
      'carrier_contacted',
      'customer_contacted',
      'note_added',
      'dispute_escalated',
      'exception_acknowledged',
      'exception_resolved',
      'carrier_reassigned'
    )
  );

create or replace function public.sync_waypoint_delivery_exception()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  assignment public.delivery_assignments;
  waypoint public.delivery_route_waypoints;
  active_exception public.delivery_exceptions;
  delay_label text;
begin
  select * into assignment
  from public.delivery_assignments
  where request_id = new.request_id;

  select * into waypoint
  from public.delivery_route_waypoints
  where id = new.waypoint_id;

  if assignment.request_id is null or waypoint.id is null then
    return new;
  end if;

  if new.status <> 'completed' and new.late_minutes >= 10 then
    delay_label := case
      when new.late_minutes < 60 then new.late_minutes || ' minutes'
      when new.late_minutes % 60 = 0 then (new.late_minutes / 60) || ' hours'
      else (new.late_minutes / 60) || ' hours ' || (new.late_minutes % 60) || ' minutes'
    end;

    select * into active_exception
    from public.delivery_exceptions
    where request_id = new.request_id
      and waypoint_id = new.waypoint_id
      and exception_type = 'late_stop'
      and status in ('open', 'acknowledged')
    for update;

    if active_exception.id is null then
      insert into public.delivery_exceptions (
        request_id,
        waypoint_id,
        exception_type,
        severity,
        summary,
        detail
      ) values (
        new.request_id,
        new.waypoint_id,
        'late_stop',
        case when new.late_minutes >= 30 then 'critical' else 'warning' end,
        'Stop ' || waypoint.stop_order || ' is behind plan',
        waypoint.town || ' is ' || delay_label || ' behind its planned arrival.'
      ) returning * into active_exception;

      perform public.enqueue_notification(
        assignment.carrier_id,
        'stop_late',
        'Stop ' || waypoint.stop_order || ' is running late',
        waypoint.town || ' is ' || delay_label || ' behind plan. Keep your customer updated.',
        new.request_id,
        '/deliveries/' || new.request_id,
        'late-stop-carrier:' || active_exception.id
      );

      perform public.enqueue_notification(
        assignment.customer_id,
        'stop_late',
        'Delivery timing updated',
        'Stop ' || waypoint.stop_order || ' in ' || waypoint.town || ' is ' || delay_label || ' behind plan.',
        new.request_id,
        '/deliveries/' || new.request_id,
        'late-stop-customer:' || active_exception.id
      );
    else
      update public.delivery_exceptions
      set severity = case when new.late_minutes >= 30 then 'critical' else 'warning' end,
          detail = waypoint.town || ' is ' || delay_label || ' behind its planned arrival.'
      where id = active_exception.id;
    end if;
  else
    update public.delivery_exceptions
    set status = 'resolved',
        resolved_at = now(),
        detail = case
          when new.status = 'completed' then 'The stop was completed.'
          else 'The stop returned to its planned arrival window.'
        end
    where request_id = new.request_id
      and waypoint_id = new.waypoint_id
      and exception_type = 'late_stop'
      and status in ('open', 'acknowledged');
  end if;

  if new.status <> 'completed'
     and new.proximity_status in ('nearby', 'at_stop')
     and (
       tg_op = 'INSERT'
       or old.proximity_status is distinct from new.proximity_status
     ) then
    perform public.enqueue_notification(
      assignment.carrier_id,
      'stop_nearby',
      case when new.proximity_status = 'at_stop'
        then 'You are at stop ' || waypoint.stop_order
        else 'Stop ' || waypoint.stop_order || ' is within 1 km'
      end,
      waypoint.contact_name || ' in ' || waypoint.town || ' is close. Mark arrival when safely parked.',
      new.request_id,
      '/deliveries/' || new.request_id,
      'nearby-stop-carrier:' || new.waypoint_id || ':' || coalesce(new.planned_arrival_at::text, 'unscheduled')
    );

    perform public.enqueue_notification(
      assignment.customer_id,
      'carrier_approaching',
      'Carrier approaching stop ' || waypoint.stop_order,
      'Your carrier is close to ' || waypoint.town || '. The live ETA is available in your delivery workspace.',
      new.request_id,
      '/deliveries/' || new.request_id,
      'nearby-stop-customer:' || new.waypoint_id || ':' || coalesce(new.planned_arrival_at::text, 'unscheduled')
    );
  end if;

  return new;
end;
$$;

create trigger waypoint_progress_sync_exception
after insert or update of status, proximity_status, late_minutes, planned_arrival_at
on public.delivery_waypoint_progress
for each row execute function public.sync_waypoint_delivery_exception();

create or replace function public.list_admin_reassignment_candidates(
  p_request_id uuid
)
returns table (
  offer_id uuid,
  carrier_id uuid,
  carrier_name text,
  home_town text,
  amount_cents integer,
  vehicle_type public.vehicle_type,
  refrigerated boolean,
  estimated_pickup_at timestamptz,
  estimated_delivery_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator role required';
  end if;

  return query
  select
    offer.id,
    offer.carrier_id,
    profile.full_name,
    profile.home_town,
    offer.amount_cents,
    trip.vehicle_type,
    trip.refrigerated,
    offer.estimated_pickup_at,
    offer.estimated_delivery_at
  from public.offers offer
  join public.profiles profile on profile.id = offer.carrier_id
  join public.carrier_verifications verification
    on verification.carrier_id = offer.carrier_id
   and verification.status = 'verified'
  left join public.planned_trips trip on trip.id = offer.planned_trip_id
  left join public.delivery_assignments assignment
    on assignment.request_id = offer.request_id
  where offer.request_id = p_request_id
    and offer.id is distinct from assignment.offer_id
    and offer.state in ('pending', 'declined');
end;
$$;

revoke all on function public.list_admin_reassignment_candidates(uuid)
  from public;
grant execute on function public.list_admin_reassignment_candidates(uuid)
  to authenticated;

create or replace function public.admin_reassign_delivery(
  p_request_id uuid,
  p_offer_id uuid,
  p_note text
)
returns public.delivery_assignments
language plpgsql
security definer
set search_path = ''
as $$
declare
  administrator_id uuid := (select auth.uid());
  current_request public.delivery_requests;
  current_assignment public.delivery_assignments;
  replacement_offer public.offers;
  updated_assignment public.delivery_assignments;
  old_carrier_name text;
  new_carrier_name text;
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator role required';
  end if;

  if nullif(trim(p_note), '') is null or char_length(p_note) > 1000 then
    raise exception 'A reassignment note between 1 and 1000 characters is required';
  end if;

  select * into current_request
  from public.delivery_requests
  where id = p_request_id
  for update;

  if current_request.id is null then
    raise exception 'Delivery was not found';
  end if;

  if current_request.state not in ('accepted', 'ready_for_pickup') then
    raise exception 'Carrier reassignment is only available before collection';
  end if;

  select * into current_assignment
  from public.delivery_assignments
  where request_id = p_request_id
  for update;

  select offer.* into replacement_offer
  from public.offers offer
  join public.carrier_verifications verification
    on verification.carrier_id = offer.carrier_id
   and verification.status = 'verified'
  where offer.id = p_offer_id
    and offer.request_id = p_request_id
    and offer.id is distinct from current_assignment.offer_id
    and offer.state in ('pending', 'declined')
  for update of offer;

  if replacement_offer.id is null then
    raise exception 'A verified replacement offer was not found';
  end if;

  select full_name into old_carrier_name
  from public.profiles where id = current_assignment.carrier_id;
  select full_name into new_carrier_name
  from public.profiles where id = replacement_offer.carrier_id;

  update public.offers
  set state = 'declined'
  where id = current_assignment.offer_id;

  update public.offers
  set state = 'accepted'
  where id = replacement_offer.id;

  update public.delivery_assignments
  set offer_id = replacement_offer.id,
      carrier_id = replacement_offer.carrier_id,
      assigned_at = now()
  where request_id = p_request_id
  returning * into updated_assignment;

  delete from public.current_delivery_locations
  where request_id = p_request_id;

  perform public.schedule_delivery_waypoint_plan(p_request_id);

  update public.delivery_exceptions
  set status = 'resolved',
      resolved_by = administrator_id,
      resolved_at = now(),
      detail = 'Carrier coverage was restored by ONYA Operations.'
  where request_id = p_request_id
    and exception_type = 'carrier_unavailable'
    and status in ('open', 'acknowledged');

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
    administrator_id,
    'admin_carrier_reassigned',
    current_request.state,
    current_request.state,
    jsonb_build_object(
      'old_carrier_id', current_assignment.carrier_id,
      'new_carrier_id', replacement_offer.carrier_id,
      'old_offer_id', current_assignment.offer_id,
      'new_offer_id', replacement_offer.id,
      'note', trim(p_note)
    ),
    gen_random_uuid()
  );

  insert into public.admin_delivery_actions (
    request_id,
    administrator_id,
    action_type,
    note
  ) values (
    p_request_id,
    administrator_id,
    'carrier_reassigned',
    trim(p_note)
  );

  insert into public.delivery_messages (
    request_id,
    sender_id,
    message_type,
    body
  ) values (
    p_request_id,
    administrator_id,
    'system',
    'ONYA Operations reassigned this delivery from ' || old_carrier_name || ' to ' || new_carrier_name || '.'
  );

  perform public.enqueue_notification(
    current_assignment.carrier_id,
    'delivery_reassigned',
    'Delivery reassigned',
    'ONYA Operations removed this delivery from your run. No further action is required.',
    p_request_id,
    '/activity',
    'reassigned-old-carrier:' || p_request_id || ':' || replacement_offer.id
  );

  perform public.enqueue_notification(
    replacement_offer.carrier_id,
    'delivery_reassigned',
    'Delivery assigned to you',
    'ONYA Operations assigned this protected delivery to your run. Open the workspace for details.',
    p_request_id,
    '/deliveries/' || p_request_id,
    'reassigned-new-carrier:' || p_request_id || ':' || replacement_offer.id
  );

  perform public.enqueue_notification(
    current_assignment.customer_id,
    'delivery_reassigned',
    'Carrier coverage updated',
    new_carrier_name || ' is now assigned to your delivery. Payment protection remains active.',
    p_request_id,
    '/deliveries/' || p_request_id,
    'reassigned-customer:' || p_request_id || ':' || replacement_offer.id
  );

  return updated_assignment;
end;
$$;

revoke all on function public.admin_reassign_delivery(uuid, uuid, text)
  from public;
grant execute on function public.admin_reassign_delivery(uuid, uuid, text)
  to authenticated;

create or replace function public.admin_update_delivery_exception(
  p_exception_id uuid,
  p_status text,
  p_note text
)
returns public.delivery_exceptions
language plpgsql
security definer
set search_path = ''
as $$
declare
  administrator_id uuid := (select auth.uid());
  current_exception public.delivery_exceptions;
  updated_exception public.delivery_exceptions;
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator role required';
  end if;

  if p_status not in ('acknowledged', 'resolved') then
    raise exception 'Exception status must be acknowledged or resolved';
  end if;

  if nullif(trim(p_note), '') is null or char_length(p_note) > 1000 then
    raise exception 'An exception note between 1 and 1000 characters is required';
  end if;

  select * into current_exception
  from public.delivery_exceptions
  where id = p_exception_id
  for update;

  if current_exception.id is null then
    raise exception 'Delivery exception was not found';
  end if;

  update public.delivery_exceptions
  set status = p_status,
      acknowledged_by = case when p_status = 'acknowledged'
        then administrator_id else acknowledged_by end,
      acknowledged_at = case when p_status = 'acknowledged'
        then now() else acknowledged_at end,
      resolved_by = case when p_status = 'resolved'
        then administrator_id else resolved_by end,
      resolved_at = case when p_status = 'resolved'
        then now() else resolved_at end,
      detail = trim(p_note)
  where id = p_exception_id
  returning * into updated_exception;

  insert into public.admin_delivery_actions (
    request_id,
    administrator_id,
    action_type,
    note
  ) values (
    current_exception.request_id,
    administrator_id,
    case when p_status = 'acknowledged'
      then 'exception_acknowledged' else 'exception_resolved' end,
    trim(p_note)
  );

  insert into public.delivery_events (
    request_id,
    actor_id,
    event_type,
    metadata,
    idempotency_key
  ) values (
    current_exception.request_id,
    administrator_id,
    'admin_exception_' || p_status,
    jsonb_build_object(
      'exception_id', current_exception.id,
      'exception_type', current_exception.exception_type,
      'note', trim(p_note)
    ),
    gen_random_uuid()
  );

  return updated_exception;
end;
$$;

revoke all on function public.admin_update_delivery_exception(uuid, text, text)
  from public;
grant execute on function public.admin_update_delivery_exception(uuid, text, text)
  to authenticated;

alter publication supabase_realtime add table public.delivery_exceptions;

-- Materialise exceptions and notifications for existing delayed waypoints.
update public.delivery_waypoint_progress
set late_minutes = late_minutes
where status <> 'completed'
  and (late_minutes >= 10 or proximity_status in ('nearby', 'at_stop'));

insert into public.notifications (
  user_id,
  notification_type,
  title,
  body,
  request_id,
  action_path,
  dedupe_key
)
select
  assignment.carrier_id,
  'stop_nearby',
  case when progress.proximity_status = 'at_stop'
    then 'You are at stop ' || waypoint.stop_order
    else 'Stop ' || waypoint.stop_order || ' is within 1 km'
  end,
  waypoint.contact_name || ' in ' || waypoint.town
    || ' is close. Mark arrival when safely parked.',
  progress.request_id,
  '/deliveries/' || progress.request_id,
  'nearby-stop-carrier:' || progress.waypoint_id || ':'
    || coalesce(progress.planned_arrival_at::text, 'unscheduled')
from public.delivery_waypoint_progress progress
join public.delivery_assignments assignment
  on assignment.request_id = progress.request_id
join public.delivery_route_waypoints waypoint
  on waypoint.id = progress.waypoint_id
where progress.status <> 'completed'
  and progress.proximity_status in ('nearby', 'at_stop')
on conflict (user_id, dedupe_key) do nothing;

insert into public.notifications (
  user_id,
  notification_type,
  title,
  body,
  request_id,
  action_path,
  dedupe_key
)
select
  assignment.customer_id,
  'carrier_approaching',
  'Carrier approaching stop ' || waypoint.stop_order,
  'Your carrier is close to ' || waypoint.town
    || '. The live ETA is available in your delivery workspace.',
  progress.request_id,
  '/deliveries/' || progress.request_id,
  'nearby-stop-customer:' || progress.waypoint_id || ':'
    || coalesce(progress.planned_arrival_at::text, 'unscheduled')
from public.delivery_waypoint_progress progress
join public.delivery_assignments assignment
  on assignment.request_id = progress.request_id
join public.delivery_route_waypoints waypoint
  on waypoint.id = progress.waypoint_id
where progress.status <> 'completed'
  and progress.proximity_status in ('nearby', 'at_stop')
on conflict (user_id, dedupe_key) do nothing;
