-- Every delivery transition into `disputed` must create the operations case
-- consumed by the dispute desk. Keeping this at the database boundary covers
-- mobile, administrator and future automated dispute entry points.

create or replace function public.create_dispute_case_for_state_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  dispute_id uuid;
  current_actor_id uuid := (select auth.uid());
begin
  if new.state <> 'disputed' or old.state = 'disputed' then
    return new;
  end if;

  insert into public.dispute_cases (
    request_id,
    opened_by,
    status,
    priority,
    reason_code,
    summary,
    customer_statement
  ) values (
    new.id,
    current_actor_id,
    'open',
    'normal',
    'other',
    'A delivery participant reported a problem. Protected payment is paused.',
    'Submitted from the delivery workspace. Operations follow-up is required.'
  )
  on conflict (request_id) do update
  set updated_at = now()
  returning id into dispute_id;

  insert into public.dispute_case_events (
    case_id,
    actor_id,
    event_type,
    note,
    metadata
  )
  select
    dispute_id,
    current_actor_id,
    'case_opened',
    'Delivery participant opened a dispute from the delivery workspace.',
    jsonb_build_object('request_id', new.id)
  where not exists (
    select 1
    from public.dispute_case_events event
    where event.case_id = dispute_id
      and event.event_type = 'case_opened'
  );

  return new;
end;
$$;

drop trigger if exists delivery_requests_create_dispute_case
  on public.delivery_requests;
create trigger delivery_requests_create_dispute_case
after update of state on public.delivery_requests
for each row
when (new.state = 'disputed' and old.state is distinct from new.state)
execute function public.create_dispute_case_for_state_transition();

