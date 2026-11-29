-- Let carriers describe the kind of work they most want to see.
-- These are matching signals, not hard restrictions: carriers can still choose any
-- compatible job that fits a particular run.
alter table public.carrier_profiles
  add column if not exists focus_tags text[] not null default array['flexible']::text[];

update public.carrier_profiles
set focus_tags = array['flexible']::text[]
where focus_tags is null or cardinality(focus_tags) = 0;

alter table public.carrier_profiles
  drop constraint if exists carrier_profiles_focus_tags_check;

alter table public.carrier_profiles
  add constraint carrier_profiles_focus_tags_check
  check (
    cardinality(focus_tags) between 1 and 3
    and focus_tags <@ array['tradie', 'business', 'local', 'flexible']::text[]
  );

create or replace function public.update_my_carrier_focuses(p_focus_tags text[])
returns public.carrier_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  cleaned_focuses text[];
  profile public.carrier_profiles;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  select array_agg(value order by value)
    into cleaned_focuses
    from (
      select distinct lower(trim(value)) as value
      from unnest(coalesce(p_focus_tags, array[]::text[])) as raw(value)
      where trim(value) <> ''
    ) values;

  if cleaned_focuses is null
    or cardinality(cleaned_focuses) not between 1 and 3
    or not (cleaned_focuses <@ array['tradie', 'business', 'local', 'flexible']::text[])
  then
    raise exception 'Choose one to three valid carrier focuses';
  end if;

  update public.carrier_profiles
  set focus_tags = cleaned_focuses
  where carrier_id = current_user_id
  returning * into profile;

  if profile.carrier_id is null then
    raise exception 'Carrier profile not found';
  end if;

  return profile;
end;
$$;

revoke all on function public.update_my_carrier_focuses(text[]) from public;
grant execute on function public.update_my_carrier_focuses(text[]) to authenticated;

-- Surface the carrier's focus on the customer-facing route signals as context.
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
