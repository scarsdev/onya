-- Keep the seeded carrier marketplace useful after the day it was created.
--
-- This RPC is intentionally narrow: authenticated users can only refresh the
-- two known seeded trips, and only when they own one of them. Production users
-- (and databases without the seed rows) receive a harmless false result.
create or replace function public.refresh_seeded_demo_marketplace()
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  service_date date := ((now() at time zone 'Australia/Sydney')::date + 1);
  refreshed boolean := false;
begin
  if caller_id is null or not exists (
    select 1
    from public.planned_trips trip
    where trip.carrier_id = caller_id
      and trip.id in (
        '30000000-0000-0000-0000-000000000001'::uuid,
        '30000000-0000-0000-0000-000000000002'::uuid
      )
  ) then
    return false;
  end if;

  update public.planned_trips trip
  set departure_window_start = case trip.id
        when '30000000-0000-0000-0000-000000000001'::uuid
          then ((service_date + time '08:00') at time zone 'Australia/Sydney')
        else ((service_date + time '07:30') at time zone 'Australia/Sydney')
      end,
      departure_window_end = case trip.id
        when '30000000-0000-0000-0000-000000000001'::uuid
          then ((service_date + time '11:00') at time zone 'Australia/Sydney')
        else ((service_date + time '10:30') at time zone 'Australia/Sydney')
      end,
      expected_arrival_at = case trip.id
        when '30000000-0000-0000-0000-000000000001'::uuid
          then ((service_date + time '13:00') at time zone 'Australia/Sydney')
        else ((service_date + time '12:30') at time zone 'Australia/Sydney')
      end
  where trip.carrier_id = caller_id
    and trip.id in (
      '30000000-0000-0000-0000-000000000001'::uuid,
      '30000000-0000-0000-0000-000000000002'::uuid
    )
    and (trip.departure_window_start at time zone 'Australia/Sydney')::date
      is distinct from service_date;

  refreshed := found;

  update public.delivery_requests request
  set earliest_pickup_at = case request.id
        when '20000000-0000-0000-0000-000000000001'::uuid
          then ((service_date + time '07:30') at time zone 'Australia/Sydney')
        when '20000000-0000-0000-0000-000000000002'::uuid
          then ((service_date + time '08:00') at time zone 'Australia/Sydney')
        when '20000000-0000-0000-0000-000000000003'::uuid
          then ((service_date + time '08:30') at time zone 'Australia/Sydney')
        when '20000000-0000-0000-0000-000000000004'::uuid
          then ((service_date + time '07:00') at time zone 'Australia/Sydney')
        when '20000000-0000-0000-0000-000000000005'::uuid
          then ((service_date + time '09:00') at time zone 'Australia/Sydney')
        else ((service_date + time '08:00') at time zone 'Australia/Sydney')
      end,
      delivery_deadline_at = case request.id
        when '20000000-0000-0000-0000-000000000001'::uuid
          then ((service_date + time '14:00') at time zone 'Australia/Sydney')
        when '20000000-0000-0000-0000-000000000002'::uuid
          then ((service_date + time '15:30') at time zone 'Australia/Sydney')
        when '20000000-0000-0000-0000-000000000003'::uuid
          then ((service_date + time '16:00') at time zone 'Australia/Sydney')
        when '20000000-0000-0000-0000-000000000004'::uuid
          then ((service_date + time '13:30') at time zone 'Australia/Sydney')
        when '20000000-0000-0000-0000-000000000005'::uuid
          then ((service_date + time '17:00') at time zone 'Australia/Sydney')
        else ((service_date + time '18:00') at time zone 'Australia/Sydney')
      end
  where request.id between
      '20000000-0000-0000-0000-000000000001'::uuid
      and '20000000-0000-0000-0000-000000000006'::uuid
    and request.state = 'open'
    and (request.earliest_pickup_at at time zone 'Australia/Sydney')::date
      is distinct from service_date;

  refreshed := refreshed or found;

  -- Keep the estimate on the seeded pending offer aligned with its refreshed
  -- request. Offers attached to work already underway are left untouched.
  update public.offers offer
  set estimated_pickup_at = ((service_date + time '08:00') at time zone 'Australia/Sydney'),
      estimated_delivery_at = ((service_date + time '12:30') at time zone 'Australia/Sydney')
  where offer.id = '40000000-0000-0000-0000-000000000001'::uuid
    and offer.state = 'pending'
    and exists (
      select 1
      from public.delivery_requests request
      where request.id = offer.request_id
        and request.state = 'open'
    )
    and (offer.estimated_pickup_at at time zone 'Australia/Sydney')::date
      is distinct from service_date;

  refreshed := refreshed or found;
  return refreshed;
end;
$$;

revoke all on function public.refresh_seeded_demo_marketplace() from public;
grant execute on function public.refresh_seeded_demo_marketplace() to authenticated;
