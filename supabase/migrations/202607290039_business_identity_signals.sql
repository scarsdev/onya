alter table public.business_profiles
  add column if not exists logo_url text;

drop function if exists public.list_matching_requests_with_reputation(uuid);

create function public.list_matching_requests_with_reputation(
  p_trip_id uuid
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
  select
    match.request_id,
    request.customer_id,
    profile.full_name,
    reputation.average_rating,
    coalesce(reputation.review_count, 0),
    reputation.latest_review,
    business.owner_id is not null,
    business.trading_name,
    business.logo_url,
    business.owner_id is not null,
    match.item_name,
    match.item_category,
    match.pickup_town,
    match.pickup_postcode,
    match.destination_town,
    match.destination_postcode,
    match.earliest_pickup_at,
    match.delivery_deadline_at,
    match.proposed_bounty_cents,
    match.approximate_weight_kg,
    match.temperature_controlled,
    match.minimum_temperature_c,
    match.maximum_temperature_c,
    match.required_vehicle_type
  from public.list_matching_requests(p_trip_id) match
  join public.delivery_requests request on request.id = match.request_id
  join public.profiles profile on profile.id = request.customer_id
  left join public.business_profiles business
    on business.owner_id = request.customer_id
  left join lateral (
    select
      round(avg(review.overall_rating)::numeric, 1) as average_rating,
      count(*) as review_count,
      (
        array_agg(review.body order by review.published_at desc)
        filter (where review.body is not null)
      )[1] as latest_review
    from public.reviews review
    where review.reviewee_id = request.customer_id
      and review.subject_role = 'customer'
      and review.publication_state = 'published'
  ) reputation on true
  order by match.earliest_pickup_at, match.request_id;
$$;

revoke all on function public.list_matching_requests_with_reputation(uuid)
  from public;
grant execute on function public.list_matching_requests_with_reputation(uuid)
  to authenticated;
