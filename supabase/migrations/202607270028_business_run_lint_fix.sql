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
