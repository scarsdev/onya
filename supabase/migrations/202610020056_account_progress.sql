-- Account-only progress feed. Keep handoff codes, PIN hashes, exact addresses,
-- contacts and GPS traces private; do not restore direct verification access.
create or replace function public.get_my_account_activity()
returns table (
  request_id uuid,
  my_role text,
  delivery_state public.delivery_state,
  pickup_verified boolean,
  route_distance_meters integer,
  payment_state text,
  payment_provider text,
  amount_cents integer,
  customer_refund_cents integer,
  carrier_paid_cents integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    assignment.request_id,
    case when assignment.customer_id = (select auth.uid()) then 'customer' else 'carrier' end,
    request.state,
    verification.pickup_verified_at is not null,
    case when route.resolution_status = 'ready' then route.distance_meters else null end,
    payment.state,
    payment.provider,
    payment.amount_cents,
    payment.customer_refund_cents,
    -- Older development confirmations mark a payment released without filling
    -- carrier_paid_cents. Show its simulated release, never infer a live payout
    -- or replace an explicitly refunded/partially-refunded amount.
    case
      when payment.provider = 'development' and payment.state = 'released'
       and payment.carrier_paid_cents = 0 and payment.customer_refund_cents = 0
      then payment.carrier_earning_cents
      else payment.carrier_paid_cents
    end
  from public.delivery_assignments assignment
  join public.delivery_requests request on request.id = assignment.request_id
  left join public.delivery_verifications verification on verification.request_id = assignment.request_id
  left join public.protected_payments payment on payment.request_id = assignment.request_id
  left join public.delivery_route_geometry route on route.request_id = assignment.request_id
  where assignment.customer_id = (select auth.uid())
     or assignment.carrier_id = (select auth.uid())
  order by assignment.request_id;
$$;

revoke all on function public.get_my_account_activity() from public, anon;
grant execute on function public.get_my_account_activity() to authenticated;
