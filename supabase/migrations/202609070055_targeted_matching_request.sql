-- Return one Signals job without sending the carrier's full matched feed to a
-- detail screen. The underlying RPC retains the trip-ownership and matching
-- checks, so a carrier can only retrieve a request that belongs in their feed.
create function public.get_matching_request_with_reputation(
  p_trip_id uuid,
  p_request_id uuid
)
returns table (
  request_id uuid,
  customer_id uuid,
  customer_name text,
  customer_rating numeric,
  customer_review_count bigint,
  customer_latest_review text,
  customer_is_business boolean,
  business_name text,
  business_logo_url text,
  business_is_power_user boolean,
  item_name text,
  item_category public.item_category,
  pickup_town text,
  pickup_postcode text,
  destination_town text,
  destination_postcode text,
  earliest_pickup_at timestamptz,
  delivery_deadline_at timestamptz,
  proposed_bounty_cents integer,
  approximate_weight_kg numeric,
  temperature_controlled boolean,
  minimum_temperature_c numeric,
  maximum_temperature_c numeric,
  required_vehicle_type public.vehicle_type
)
language sql
stable
security definer
set search_path = ''
as $$
  select match.*
  from public.list_matching_requests_with_reputation(p_trip_id) match
  where match.request_id = p_request_id
  limit 1;
$$;

revoke all on function public.get_matching_request_with_reputation(uuid, uuid)
  from public;
grant execute on function public.get_matching_request_with_reputation(uuid, uuid)
  to authenticated;
