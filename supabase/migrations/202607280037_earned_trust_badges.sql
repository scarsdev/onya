-- Earned carrier trust is calculated on the server from delivery outcomes,
-- published reviews, disputes and verification state. Paid subscriptions are
-- deliberately absent from this calculation.

create table public.carrier_performance_history (
  carrier_id uuid primary key references public.profiles (id) on delete cascade,
  completed_deliveries integer not null default 0
    check (completed_deliveries >= 0),
  eligible_delivery_attempts integer not null default 0
    check (eligible_delivery_attempts >= completed_deliveries),
  last_completed_at timestamptz,
  source_note text not null
    check (char_length(trim(source_note)) between 3 and 500),
  imported_at timestamptz not null default now()
);

alter table public.carrier_performance_history enable row level security;
revoke all on public.carrier_performance_history from anon, authenticated;

create or replace function public.get_carrier_trust_profile(
  p_carrier_id uuid
)
returns table (
  carrier_id uuid,
  completed_deliveries bigint,
  completion_rate numeric,
  average_rating numeric,
  review_count bigint,
  last_completed_at timestamptz,
  unresolved_serious_disputes bigint,
  is_verified boolean,
  is_power_carrier boolean,
  earned_badges text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  with live_delivery as (
    select
      count(*) filter (where request.state = 'completed')::bigint
        as completed_deliveries,
      count(*) filter (
        where request.state in ('completed', 'cancelled', 'disputed')
      )::bigint as eligible_delivery_attempts,
      max(request.updated_at) filter (where request.state = 'completed')
        as last_completed_at
    from public.delivery_assignments assignment
    join public.delivery_requests request on request.id = assignment.request_id
    where assignment.carrier_id = p_carrier_id
  ),
  published_reputation as (
    select
      round(avg(review.overall_rating)::numeric, 1) as average_rating,
      count(*)::bigint as review_count
    from public.reviews review
    where review.reviewee_id = p_carrier_id
      and review.subject_role = 'carrier'
      and review.publication_state = 'published'
  ),
  serious_disputes as (
    select count(*)::bigint as dispute_count
    from public.dispute_cases dispute
    join public.delivery_assignments assignment
      on assignment.request_id = dispute.request_id
    where assignment.carrier_id = p_carrier_id
      and dispute.status <> 'resolved'
      and dispute.priority in ('high', 'urgent')
  ),
  source as (
    select
      coalesce(history.completed_deliveries, 0)::bigint
        + coalesce(live.completed_deliveries, 0) as completed_deliveries,
      coalesce(history.eligible_delivery_attempts, 0)::bigint
        + coalesce(live.eligible_delivery_attempts, 0)
        as eligible_delivery_attempts,
      greatest(history.last_completed_at, live.last_completed_at)
        as last_completed_at,
      reputation.average_rating,
      coalesce(reputation.review_count, 0) as review_count,
      coalesce(dispute.dispute_count, 0) as unresolved_serious_disputes,
      coalesce(verification.status = 'verified', false) as is_verified,
      coalesce(cold_chain.is_approved, false) as cold_chain_verified
    from (select 1) singleton
    left join public.carrier_performance_history history
      on history.carrier_id = p_carrier_id
    left join live_delivery live on true
    left join published_reputation reputation on true
    left join serious_disputes dispute on true
    left join public.carrier_verifications verification
      on verification.carrier_id = p_carrier_id
    left join lateral (
      select true as is_approved
      from public.carrier_verification_documents document
      where document.carrier_id = p_carrier_id
        and document.document_type = 'cold_chain'
        and document.status = 'approved'
        and (document.expires_on is null or document.expires_on >= current_date)
      limit 1
    ) cold_chain on true
  ),
  eligibility as (
    select
      source.*,
      case
        when source.eligible_delivery_attempts = 0 then 0::numeric
        else round(
          source.completed_deliveries::numeric
          / source.eligible_delivery_attempts::numeric,
          3
        )
      end as completion_rate,
      (
        source.completed_deliveries >= 25
        and source.average_rating >= 4.7
        and source.eligible_delivery_attempts > 0
        and (
          source.completed_deliveries::numeric
          / source.eligible_delivery_attempts::numeric
        ) >= 0.95
        and source.unresolved_serious_disputes = 0
        and source.last_completed_at >= now() - interval '90 days'
      ) as is_power_carrier
    from source
  )
  select
    p_carrier_id,
    eligibility.completed_deliveries,
    eligibility.completion_rate,
    eligibility.average_rating,
    eligibility.review_count,
    eligibility.last_completed_at,
    eligibility.unresolved_serious_disputes,
    eligibility.is_verified,
    eligibility.is_power_carrier,
    array_remove(array[
      case when eligibility.is_power_carrier then 'power_carrier' end,
      case when eligibility.is_verified then 'verified_carrier' end,
      case
        when eligibility.is_verified and eligibility.cold_chain_verified
          then 'cold_chain_verified'
      end,
      case when eligibility.completed_deliveries >= 100 then '100_deliveries' end,
      case
        when eligibility.completed_deliveries >= 50
          and eligibility.completed_deliveries < 100
          then '50_deliveries'
      end
    ]::text[], null)
  from eligibility;
$$;

revoke all on function public.get_carrier_trust_profile(uuid) from public;
grant execute on function public.get_carrier_trust_profile(uuid)
  to authenticated;

create or replace function public.get_my_carrier_trust_profile()
returns table (
  carrier_id uuid,
  completed_deliveries bigint,
  completion_rate numeric,
  average_rating numeric,
  review_count bigint,
  last_completed_at timestamptz,
  unresolved_serious_disputes bigint,
  is_verified boolean,
  is_power_carrier boolean,
  earned_badges text[]
)
language sql
stable
security invoker
set search_path = ''
as $$
  select *
  from public.get_carrier_trust_profile((select auth.uid()));
$$;

revoke all on function public.get_my_carrier_trust_profile() from public;
grant execute on function public.get_my_carrier_trust_profile()
  to authenticated;

drop function public.list_owned_request_offers_with_reputation(uuid);
create function public.list_owned_request_offers_with_reputation(
  p_request_id uuid
)
returns table (
  offer_id uuid,
  carrier_id uuid,
  carrier_name text,
  carrier_rating numeric,
  carrier_review_count bigint,
  carrier_latest_review text,
  carrier_completed_deliveries bigint,
  carrier_completion_rate numeric,
  carrier_is_verified boolean,
  carrier_is_power_carrier boolean,
  carrier_earned_badges text[],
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
    trust.completed_deliveries,
    trust.completion_rate,
    trust.is_verified,
    trust.is_power_carrier,
    trust.earned_badges,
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
  left join lateral public.get_carrier_trust_profile(offer.carrier_id)
    trust on true
  order by offer.amount_cents, offer.offer_id;
$$;

revoke all on function public.list_owned_request_offers_with_reputation(uuid)
  from public;
grant execute on function public.list_owned_request_offers_with_reputation(uuid)
  to authenticated;

drop function public.list_nearby_carrier_trips();
create function public.list_nearby_carrier_trips()
returns table (
  trip_id uuid,
  carrier_id uuid,
  carrier_name text,
  carrier_rating numeric,
  carrier_review_count bigint,
  carrier_completed_deliveries bigint,
  carrier_is_verified boolean,
  carrier_is_power_carrier boolean,
  carrier_earned_badges text[],
  origin_town text,
  origin_postcode text,
  destination_town text,
  destination_postcode text,
  departure_window_start timestamptz,
  expected_arrival_at timestamptz,
  vehicle_type public.vehicle_type,
  refrigerated boolean,
  available_weight_kg numeric,
  suggested_bounty_cents integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with reputation as (
    select
      review.reviewee_id,
      round(avg(review.overall_rating)::numeric, 1) as rating,
      count(*) as review_count
    from public.reviews review
    where review.subject_role = 'carrier'
      and review.publication_state = 'published'
    group by review.reviewee_id
  )
  select
    trip.id,
    trip.carrier_id,
    profile.full_name,
    reputation.rating,
    coalesce(reputation.review_count, 0),
    trust.completed_deliveries,
    trust.is_verified,
    trust.is_power_carrier,
    trust.earned_badges,
    trip.origin_town,
    trip.origin_postcode,
    trip.destination_town,
    trip.destination_postcode,
    trip.departure_window_start,
    trip.expected_arrival_at,
    trip.vehicle_type,
    trip.refrigerated,
    trip.available_weight_kg,
    (2500 + round(trip.maximum_detour_km * 100)::integer)
  from public.planned_trips trip
  join public.profiles profile on profile.id = trip.carrier_id
  left join reputation on reputation.reviewee_id = trip.carrier_id
  left join lateral public.get_carrier_trust_profile(trip.carrier_id)
    trust on true
  where trip.departure_window_end >= now()
  order by trip.departure_window_start
  limit 12;
$$;

revoke all on function public.list_nearby_carrier_trips() from public;
grant execute on function public.list_nearby_carrier_trips()
  to authenticated;
