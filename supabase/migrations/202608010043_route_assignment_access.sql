-- Evaluate assignment access without nesting delivery_requests RLS inside the
-- route policy. The helper exposes only a yes/no answer for the current user.

create or replace function public.can_access_assigned_delivery_route(
  p_request_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.delivery_assignments assignment
    join public.delivery_requests request
      on request.id = assignment.request_id
    where assignment.request_id = p_request_id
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
  );
$$;

revoke all on function public.can_access_assigned_delivery_route(uuid)
  from public;
grant execute on function public.can_access_assigned_delivery_route(uuid)
  to authenticated;

drop policy if exists delivery_route_geometry_select_paid_assignment
  on public.delivery_route_geometry;
create policy delivery_route_geometry_select_paid_assignment
  on public.delivery_route_geometry for select
  to authenticated
  using (
    (select public.can_access_assigned_delivery_route(request_id))
  );

