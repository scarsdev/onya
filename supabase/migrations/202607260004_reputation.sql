create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.delivery_requests (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id),
  reviewee_id uuid not null references public.profiles (id),
  subject_role public.user_role not null,
  overall_rating smallint not null check (overall_rating between 1 and 5),
  body text check (body is null or char_length(body) <= 1000),
  tags text[] not null default '{}',
  publication_state text not null default 'pending'
    check (publication_state in ('pending', 'published', 'hidden')),
  created_at timestamptz not null default now(),
  published_at timestamptz,
  unique (request_id, reviewer_id),
  check (reviewer_id <> reviewee_id),
  check (subject_role in ('customer', 'carrier')),
  check (
    (publication_state = 'published' and published_at is not null)
    or publication_state <> 'published'
  )
);

create index reviews_reviewee_role_published_idx
  on public.reviews (reviewee_id, subject_role, published_at desc)
  where publication_state = 'published';
create index reviews_reviewer_idx on public.reviews (reviewer_id, created_at desc);

alter table public.reviews enable row level security;

create policy reviews_select_safe
  on public.reviews for select
  to authenticated
  using (
    publication_state = 'published'
    or reviewer_id = (select auth.uid())
    or reviewee_id = (select auth.uid())
  );

revoke all on public.reviews from anon;
revoke insert, update, delete on public.reviews from authenticated;
grant select on public.reviews to authenticated;

create or replace function public.list_matching_requests_with_reputation(
  p_trip_id uuid
)
returns table (
  request_id uuid,
  customer_id uuid,
  customer_name text,
  customer_rating numeric,
  customer_review_count bigint,
  customer_latest_review text,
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

create or replace function public.list_owned_request_offers_with_reputation(
  p_request_id uuid
)
returns table (
  offer_id uuid,
  carrier_id uuid,
  carrier_name text,
  carrier_rating numeric,
  carrier_review_count bigint,
  carrier_latest_review text,
  amount_cents integer,
  message text,
  estimated_pickup_at timestamptz,
  estimated_delivery_at timestamptz,
  offer_state public.offer_state,
  trip_origin_town text,
  trip_destination_town text,
  vehicle_type public.vehicle_type,
  refrigerated boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    offer.offer_id,
    offer.carrier_id,
    offer.carrier_name,
    reputation.average_rating,
    coalesce(reputation.review_count, 0),
    reputation.latest_review,
    offer.amount_cents,
    offer.message,
    offer.estimated_pickup_at,
    offer.estimated_delivery_at,
    offer.offer_state,
    offer.trip_origin_town,
    offer.trip_destination_town,
    offer.vehicle_type,
    offer.refrigerated
  from public.list_owned_request_offers(p_request_id) offer
  left join lateral (
    select
      round(avg(review.overall_rating)::numeric, 1) as average_rating,
      count(*) as review_count,
      (
        array_agg(review.body order by review.published_at desc)
        filter (where review.body is not null)
      )[1] as latest_review
    from public.reviews review
    where review.reviewee_id = offer.carrier_id
      and review.subject_role = 'carrier'
      and review.publication_state = 'published'
  ) reputation on true
  order by offer.amount_cents, offer.offer_id;
$$;

revoke all on function public.list_matching_requests_with_reputation(uuid)
  from public;
grant execute on function public.list_matching_requests_with_reputation(uuid)
  to authenticated;
revoke all on function public.list_owned_request_offers_with_reputation(uuid)
  from public;
grant execute on function public.list_owned_request_offers_with_reputation(uuid)
  to authenticated;
