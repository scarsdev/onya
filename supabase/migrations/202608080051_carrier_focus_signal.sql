-- Add carrier focus context to customer route signals. This is split out so
-- existing local databases can apply it without resetting their data.
drop function if exists public.list_nearby_carrier_trips();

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
  carrier_focus_tags text[],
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
    coalesce(carrier_profile.focus_tags, array['flexible']::text[]),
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
  left join public.carrier_profiles carrier_profile
    on carrier_profile.carrier_id = trip.carrier_id
  left join reputation on reputation.reviewee_id = trip.carrier_id
  left join lateral public.get_carrier_trust_profile(trip.carrier_id)
    trust on true
  where trip.departure_window_end >= now()
  order by trip.departure_window_start
  limit 12;
$$;

revoke all on function public.list_nearby_carrier_trips() from public;
grant execute on function public.list_nearby_carrier_trips() to authenticated;
