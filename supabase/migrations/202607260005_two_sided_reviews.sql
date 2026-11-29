drop policy reviews_select_safe on public.reviews;

create policy reviews_select_safe
  on public.reviews for select
  to authenticated
  using (
    publication_state = 'published'
    or reviewer_id = (select auth.uid())
  );

create or replace function public.list_reviewable_deliveries()
returns table (
  request_id uuid,
  my_role public.user_role,
  counterpart_id uuid,
  counterpart_name text,
  pickup_town text,
  destination_town text,
  item_name text,
  completed_at timestamptz,
  my_review_id uuid,
  my_review_state text,
  counterpart_has_review boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    request.id,
    case
      when request.customer_id = auth.uid() then 'customer'::public.user_role
      else 'carrier'::public.user_role
    end,
    case
      when request.customer_id = auth.uid() then accepted_offer.carrier_id
      else request.customer_id
    end,
    counterpart.full_name,
    request.pickup_town,
    request.destination_town,
    item.name,
    coalesce(completion.completed_at, request.updated_at),
    own_review.id,
    own_review.publication_state,
    exists (
      select 1
      from public.reviews counterpart_review
      where counterpart_review.request_id = request.id
        and counterpart_review.reviewer_id <> auth.uid()
    )
  from public.delivery_requests request
  join public.offers accepted_offer
    on accepted_offer.request_id = request.id
   and accepted_offer.state = 'accepted'
  join public.profiles counterpart
    on counterpart.id = case
      when request.customer_id = auth.uid() then accepted_offer.carrier_id
      else request.customer_id
    end
  left join lateral (
    select delivery_item.name
    from public.delivery_items delivery_item
    where delivery_item.request_id = request.id
    order by delivery_item.created_at, delivery_item.id
    limit 1
  ) item on true
  left join lateral (
    select max(event.created_at) as completed_at
    from public.delivery_events event
    where event.request_id = request.id
      and event.to_state = 'completed'
  ) completion on true
  left join public.reviews own_review
    on own_review.request_id = request.id
   and own_review.reviewer_id = auth.uid()
  where request.state = 'completed'
    and (
      request.customer_id = auth.uid()
      or accepted_offer.carrier_id = auth.uid()
    )
  order by coalesce(completion.completed_at, request.updated_at) desc, request.id;
$$;

create or replace function public.submit_delivery_review(
  p_request_id uuid,
  p_overall_rating smallint,
  p_body text default null,
  p_tags text[] default '{}'
)
returns public.reviews
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  target_request public.delivery_requests;
  accepted_carrier_id uuid;
  target_reviewee_id uuid;
  target_subject_role public.user_role;
  inserted_review public.reviews;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_overall_rating < 1 or p_overall_rating > 5 then
    raise exception 'Rating must be between 1 and 5';
  end if;

  if p_body is not null and char_length(trim(p_body)) > 1000 then
    raise exception 'Review must be 1000 characters or fewer';
  end if;

  if coalesce(cardinality(p_tags), 0) > 5 then
    raise exception 'Choose no more than five review tags';
  end if;

  if exists (
    select 1
    from unnest(coalesce(p_tags, '{}'::text[])) tag
    where char_length(tag) > 40
  ) then
    raise exception 'Review tags must be 40 characters or fewer';
  end if;

  select request.*
  into target_request
  from public.delivery_requests request
  where request.id = p_request_id
  for update;

  if target_request.id is null or target_request.state <> 'completed' then
    raise exception 'Reviews are available after a completed delivery';
  end if;

  select offer.carrier_id
  into accepted_carrier_id
  from public.offers offer
  where offer.request_id = p_request_id
    and offer.state = 'accepted'
  limit 1;

  if accepted_carrier_id is null then
    raise exception 'This delivery has no accepted carrier';
  end if;

  if current_user_id = target_request.customer_id then
    target_reviewee_id := accepted_carrier_id;
    target_subject_role := 'carrier';
  elsif current_user_id = accepted_carrier_id then
    target_reviewee_id := target_request.customer_id;
    target_subject_role := 'customer';
  else
    raise exception 'Only delivery participants can leave a review';
  end if;

  insert into public.reviews (
    request_id,
    reviewer_id,
    reviewee_id,
    subject_role,
    overall_rating,
    body,
    tags,
    publication_state
  ) values (
    p_request_id,
    current_user_id,
    target_reviewee_id,
    target_subject_role,
    p_overall_rating,
    nullif(trim(p_body), ''),
    coalesce(p_tags, '{}'::text[]),
    'pending'
  )
  returning * into inserted_review;

  if exists (
    select 1
    from public.reviews counterpart_review
    where counterpart_review.request_id = p_request_id
      and counterpart_review.reviewer_id <> current_user_id
  ) then
    update public.reviews review
    set
      publication_state = 'published',
      published_at = now()
    where review.request_id = p_request_id
      and review.publication_state = 'pending';

    select review.*
    into inserted_review
    from public.reviews review
    where review.id = inserted_review.id;
  end if;

  return inserted_review;
exception
  when unique_violation then
    raise exception 'You have already reviewed this delivery';
end;
$$;

revoke all on function public.list_reviewable_deliveries() from public;
grant execute on function public.list_reviewable_deliveries() to authenticated;

revoke all on function public.submit_delivery_review(uuid, smallint, text, text[])
  from public;
grant execute on function public.submit_delivery_review(uuid, smallint, text, text[])
  to authenticated;
