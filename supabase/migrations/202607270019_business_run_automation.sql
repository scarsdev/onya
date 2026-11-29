-- Automatic Business Runs.
-- A cron worker materialises due schedule slots as ordinary delivery drafts.
-- The partial unique index makes retries idempotent, while owner-scoped RPCs
-- handle review, reschedule and skip actions.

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
    'system'
  )
);

alter table public.business_run_instances
  add column schedule_id uuid references public.business_run_schedules (id) on delete set null,
  add column scheduled_pickup_at timestamptz,
  add column status text not null default 'manual'
    check (
      status in (
        'manual',
        'generating',
        'draft_ready',
        'reviewing',
        'rescheduled',
        'skipped',
        'posted',
        'carrier_selected',
        'assigned',
        'completed'
      )
    );

alter table public.business_run_instances
  alter column request_id drop not null,
  drop constraint business_run_instances_request_id_fkey,
  add constraint business_run_instances_request_id_fkey
    foreign key (request_id)
    references public.delivery_requests (id)
    on delete set null;

alter table public.business_run_instances
  add constraint business_run_instance_schedule_shape check (
    (
      source = 'manual_repeat'
      and schedule_id is null
      and scheduled_pickup_at is null
      and status = 'manual'
    )
    or (
      source = 'schedule'
      and schedule_id is not null
      and scheduled_pickup_at is not null
      and status <> 'manual'
    )
  );

create unique index business_run_instances_schedule_slot_idx
  on public.business_run_instances (schedule_id, scheduled_pickup_at)
  where source = 'schedule';

create index business_run_instances_schedule_idx
  on public.business_run_instances (schedule_id, scheduled_pickup_at desc);

create index business_run_instances_owner_status_idx
  on public.business_run_instances (owner_id, status, scheduled_pickup_at);

create or replace function public.sync_business_run_instance_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.business_run_instances
  set status = case
    when new.state = 'open' then 'posted'
    when new.state in ('offer_selected', 'payment_required')
      then 'carrier_selected'
    when new.state in (
      'accepted',
      'ready_for_pickup',
      'collected',
      'in_transit',
      'arriving',
      'delivered_pending_confirmation'
    ) then 'assigned'
    when new.state = 'completed' then 'completed'
    else status
  end
  where request_id = new.id
    and source = 'schedule';

  return new;
end;
$$;

create trigger delivery_requests_sync_business_run
after update of state on public.delivery_requests
for each row
when (old.state is distinct from new.state)
execute function public.sync_business_run_instance_status();

create or replace function public.materialize_scheduled_business_run(
  p_schedule_id uuid,
  p_scheduled_pickup_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  schedule_record public.business_run_schedules;
  run_template public.business_run_templates;
  supplier public.business_suppliers;
  instance_id uuid;
  new_request_id uuid;
begin
  select *
  into schedule_record
  from public.business_run_schedules
  where id = p_schedule_id
    and active
  for update skip locked;

  if schedule_record.id is null then
    return false;
  end if;

  select *
  into run_template
  from public.business_run_templates
  where id = schedule_record.template_id
    and owner_id = schedule_record.owner_id
    and active;

  if run_template.id is null then
    return false;
  end if;

  select *
  into supplier
  from public.business_suppliers
  where id = run_template.supplier_id
    and owner_id = schedule_record.owner_id;

  if supplier.id is null then
    return false;
  end if;

  insert into public.business_run_instances (
    owner_id,
    template_id,
    schedule_id,
    request_id,
    source,
    scheduled_pickup_at,
    status
  ) values (
    schedule_record.owner_id,
    run_template.id,
    schedule_record.id,
    null,
    'schedule',
    p_scheduled_pickup_at,
    'generating'
  )
  on conflict (schedule_id, scheduled_pickup_at)
    where source = 'schedule'
  do nothing
  returning id into instance_id;

  if instance_id is null then
    return false;
  end if;

  insert into public.delivery_requests (
    customer_id,
    state,
    pickup_town,
    pickup_postcode,
    destination_town,
    destination_postcode,
    pickup_address,
    destination_address,
    pickup_contact,
    destination_contact,
    earliest_pickup_at,
    delivery_deadline_at,
    proposed_bounty_cents,
    allow_offers,
    required_vehicle_type,
    notes
  ) values (
    schedule_record.owner_id,
    'draft',
    supplier.town,
    supplier.postcode,
    run_template.destination_town,
    run_template.destination_postcode,
    jsonb_build_object('address_line', supplier.address_line),
    jsonb_build_object('address_line', run_template.destination_address_line),
    jsonb_build_object('name', supplier.contact_name, 'phone', supplier.contact_phone),
    jsonb_build_object(
      'name', run_template.destination_contact_name,
      'phone', run_template.destination_contact_phone
    ),
    p_scheduled_pickup_at,
    p_scheduled_pickup_at + interval '8 hours',
    run_template.bounty_cents,
    true,
    run_template.required_vehicle_type,
    run_template.notes
  )
  returning id into new_request_id;

  insert into public.delivery_items (
    request_id,
    name,
    description,
    category,
    quantity,
    quantity_unit,
    approximate_weight_kg,
    declared_value_cents,
    fragile,
    temperature_controlled,
    minimum_temperature_c,
    maximum_temperature_c
  ) values (
    new_request_id,
    run_template.item_name,
    run_template.item_description,
    run_template.item_category,
    run_template.quantity,
    run_template.quantity_unit,
    run_template.approximate_weight_kg,
    run_template.declared_value_cents,
    run_template.fragile,
    run_template.temperature_controlled,
    run_template.minimum_temperature_c,
    run_template.maximum_temperature_c
  );

  update public.business_run_instances
  set request_id = new_request_id,
      status = 'draft_ready'
  where id = instance_id;

  perform public.enqueue_notification(
    schedule_record.owner_id,
    'business_run_ready',
    'Scheduled run ready to review',
    run_template.name || ' is prepared. Review the details before it enters the marketplace.',
    new_request_id,
    '/business-runs',
    'business-run-ready:' || instance_id
  );

  return true;
end;
$$;

revoke all on function public.materialize_scheduled_business_run(
  uuid, timestamptz
) from public;

create or replace function public.generate_due_business_runs(
  p_now timestamptz default now()
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  schedule_record public.business_run_schedules;
  candidate_date date;
  candidate_pickup timestamptz;
  created_count integer := 0;
begin
  for schedule_record in
    select schedule.*
    from public.business_run_schedules schedule
    join public.business_run_templates template
      on template.id = schedule.template_id
     and template.owner_id = schedule.owner_id
     and template.active
    where schedule.active
    order by schedule.id
  loop
    for day_offset in 0..7 loop
      candidate_date :=
        (p_now at time zone 'Australia/Sydney')::date + day_offset;

      if extract(isodow from candidate_date)::smallint =
        any(schedule_record.weekdays) then
        candidate_pickup :=
          (candidate_date + schedule_record.local_pickup_time)
          at time zone 'Australia/Sydney';

        if candidate_pickup > p_now
          and candidate_pickup <=
            p_now + make_interval(hours => schedule_record.lead_time_hours)
          and public.materialize_scheduled_business_run(
            schedule_record.id,
            candidate_pickup
          )
        then
          created_count := created_count + 1;
        end if;
      end if;
    end loop;
  end loop;

  return created_count;
end;
$$;

revoke all on function public.generate_due_business_runs(timestamptz) from public;
grant execute on function public.generate_due_business_runs(timestamptz)
  to service_role;

create or replace function public.review_scheduled_business_run(
  p_instance_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  scheduled_instance public.business_run_instances;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  update public.business_run_instances
  set status = 'reviewing'
  where id = p_instance_id
    and owner_id = current_user_id
    and source = 'schedule'
    and status in ('draft_ready', 'rescheduled', 'reviewing')
    and request_id is not null
  returning * into scheduled_instance;

  if scheduled_instance.id is null then
    raise exception 'Scheduled business run is not ready for review';
  end if;

  return scheduled_instance.request_id;
end;
$$;

revoke all on function public.review_scheduled_business_run(uuid) from public;
grant execute on function public.review_scheduled_business_run(uuid)
  to authenticated;

create or replace function public.reschedule_business_run(
  p_instance_id uuid,
  p_scheduled_pickup_at timestamptz
)
returns public.business_run_instances
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  scheduled_instance public.business_run_instances;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_scheduled_pickup_at <= now() + interval '1 hour'
    or p_scheduled_pickup_at > now() + interval '30 days' then
    raise exception 'Pickup must be between one hour and 30 days from now';
  end if;

  select *
  into scheduled_instance
  from public.business_run_instances
  where id = p_instance_id
    and owner_id = current_user_id
    and source = 'schedule'
    and status in ('draft_ready', 'reviewing', 'rescheduled')
    and request_id is not null
  for update;

  if scheduled_instance.id is null then
    raise exception 'Scheduled business run is not available to reschedule';
  end if;

  update public.delivery_requests
  set earliest_pickup_at = p_scheduled_pickup_at,
      delivery_deadline_at = p_scheduled_pickup_at + interval '8 hours'
  where id = scheduled_instance.request_id
    and customer_id = current_user_id
    and state = 'draft';

  if not found then
    raise exception 'Business run draft is no longer editable';
  end if;

  update public.business_run_instances
  set scheduled_pickup_at = p_scheduled_pickup_at,
      status = 'rescheduled'
  where id = scheduled_instance.id
  returning * into scheduled_instance;

  return scheduled_instance;
end;
$$;

revoke all on function public.reschedule_business_run(
  uuid, timestamptz
) from public;
grant execute on function public.reschedule_business_run(
  uuid, timestamptz
) to authenticated;

create or replace function public.skip_scheduled_business_run(
  p_instance_id uuid
)
returns public.business_run_instances
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  scheduled_instance public.business_run_instances;
  draft_request_id uuid;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  select *
  into scheduled_instance
  from public.business_run_instances
  where id = p_instance_id
    and owner_id = current_user_id
    and source = 'schedule'
    and status in ('draft_ready', 'reviewing', 'rescheduled')
    and request_id is not null
  for update;

  if scheduled_instance.id is null then
    raise exception 'Scheduled business run is not available to skip';
  end if;

  draft_request_id := scheduled_instance.request_id;

  update public.business_run_instances
  set request_id = null,
      status = 'skipped'
  where id = scheduled_instance.id
  returning * into scheduled_instance;

  delete from public.delivery_requests
  where id = draft_request_id
    and customer_id = current_user_id
    and state = 'draft';

  if not found then
    raise exception 'Business run draft is no longer editable';
  end if;

  return scheduled_instance;
end;
$$;

revoke all on function public.skip_scheduled_business_run(uuid) from public;
grant execute on function public.skip_scheduled_business_run(uuid)
  to authenticated;

create extension if not exists pg_cron;

select cron.schedule(
  'onya-business-runs-every-15-minutes',
  '*/15 * * * *',
  $schedule$select public.generate_due_business_runs(now());$schedule$
);
