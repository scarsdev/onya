-- Give the carrier RUN cockpit one participant-safe, set-based data source.
-- Private pickup details are only returned for assigned deliveries.

drop function if exists public.list_my_deliveries();

create or replace function public.list_my_deliveries()
returns table (
  request_id uuid,
  delivery_state public.delivery_state,
  my_role text,
  counterpart_name text,
  item_name text,
  pickup_town text,
  destination_town text,
  assigned_amount_cents integer,
  updated_at timestamptz,
  planned_trip_id uuid,
  collection_reference text,
  pickup_business_name text,
  pickup_address_line text,
  earliest_pickup_at timestamptz,
  delivery_deadline_at timestamptz,
  estimated_pickup_at timestamptz,
  estimated_delivery_at timestamptz,
  approximate_weight_kg numeric,
  temperature_controlled boolean,
  minimum_temperature_c numeric,
  maximum_temperature_c numeric,
  payment_state text,
  platform_fee_cents integer,
  carrier_earning_cents integer,
  eta_minutes integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    request.id,
    request.state,
    case
      when assignment.customer_id = (select auth.uid()) then 'customer'
      else 'carrier'
    end,
    case
      when assignment.customer_id = (select auth.uid()) then carrier.full_name
      else customer.full_name
    end,
    item.name,
    request.pickup_town,
    request.destination_town,
    offer.amount_cents,
    request.updated_at,
    offer.planned_trip_id,
    request.collection_reference,
    request.pickup_contact->>'name',
    request.pickup_address->>'address_line',
    request.earliest_pickup_at,
    request.delivery_deadline_at,
    offer.estimated_pickup_at,
    offer.estimated_delivery_at,
    item.approximate_weight_kg,
    item.temperature_controlled,
    item.minimum_temperature_c,
    item.maximum_temperature_c,
    payment.state,
    payment.platform_fee_cents,
    payment.carrier_earning_cents,
    location.eta_minutes
  from public.delivery_assignments assignment
  join public.delivery_requests request on request.id = assignment.request_id
  join public.offers offer on offer.id = assignment.offer_id
  join public.profiles customer on customer.id = assignment.customer_id
  join public.profiles carrier on carrier.id = assignment.carrier_id
  left join public.protected_payments payment on payment.request_id = request.id
  left join public.current_delivery_locations location
    on location.request_id = request.id
  left join lateral (
    select
      delivery_item.name,
      delivery_item.approximate_weight_kg,
      delivery_item.temperature_controlled,
      delivery_item.minimum_temperature_c,
      delivery_item.maximum_temperature_c
    from public.delivery_items delivery_item
    where delivery_item.request_id = request.id
    order by delivery_item.created_at
    limit 1
  ) item on true
  where assignment.customer_id = (select auth.uid())
     or assignment.carrier_id = (select auth.uid())
  order by
    case when request.state in ('completed', 'cancelled') then 1 else 0 end,
    coalesce(offer.estimated_pickup_at, request.earliest_pickup_at) asc,
    request.updated_at desc;
$$;

revoke all on function public.list_my_deliveries() from public;
grant execute on function public.list_my_deliveries() to authenticated;
