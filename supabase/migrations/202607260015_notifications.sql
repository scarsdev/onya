create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  notification_type text not null check (
    notification_type in (
      'matching_trip',
      'new_offer',
      'offer_accepted',
      'payment_required',
      'collection_reminder',
      'item_collected',
      'carrier_approaching',
      'delivery_completed',
      'review_available',
      'dispute_update',
      'verification_update',
      'payment_update',
      'system'
    )
  ),
  title text not null check (char_length(title) between 1 and 100),
  body text not null check (char_length(body) between 1 and 280),
  request_id uuid references public.delivery_requests (id) on delete cascade,
  action_path text check (action_path is null or action_path like '/%'),
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

create index notifications_user_created_idx
  on public.notifications (user_id, created_at desc);
create index notifications_user_unread_idx
  on public.notifications (user_id, created_at desc)
  where read_at is null;

alter table public.notifications enable row level security;

create policy notifications_select_own
  on public.notifications for select
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.notifications from anon;
revoke insert, update, delete on public.notifications from authenticated;
grant select on public.notifications to authenticated;

create or replace function public.enqueue_notification(
  p_user_id uuid,
  p_notification_type text,
  p_title text,
  p_body text,
  p_request_id uuid default null,
  p_action_path text default null,
  p_dedupe_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  notification_id uuid;
begin
  insert into public.notifications (
    user_id,
    notification_type,
    title,
    body,
    request_id,
    action_path,
    dedupe_key
  )
  values (
    p_user_id,
    p_notification_type,
    p_title,
    p_body,
    p_request_id,
    p_action_path,
    p_dedupe_key
  )
  on conflict (user_id, dedupe_key) do nothing
  returning id into notification_id;

  return notification_id;
end;
$$;

revoke all on function public.enqueue_notification(
  uuid, text, text, text, uuid, text, text
) from public;

create or replace function public.mark_notification_read(p_notification_id uuid)
returns public.notifications
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_notification public.notifications;
begin
  update public.notifications
  set read_at = coalesce(read_at, now())
  where id = p_notification_id
    and user_id = (select auth.uid())
  returning * into updated_notification;

  if updated_notification.id is null then
    raise exception 'Notification was not found';
  end if;

  return updated_notification;
end;
$$;

create or replace function public.mark_all_notifications_read()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_count integer;
begin
  update public.notifications
  set read_at = now()
  where user_id = (select auth.uid())
    and read_at is null;

  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

revoke all on function public.mark_notification_read(uuid) from public;
grant execute on function public.mark_notification_read(uuid) to authenticated;
revoke all on function public.mark_all_notifications_read() from public;
grant execute on function public.mark_all_notifications_read() to authenticated;

create or replace function public.notify_offer_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  customer_id uuid;
  route_label text;
begin
  select
    request.customer_id,
    request.pickup_town || ' → ' || request.destination_town
  into customer_id, route_label
  from public.delivery_requests request
  where request.id = new.request_id;

  if tg_op = 'INSERT' then
    perform public.enqueue_notification(
      customer_id,
      'new_offer',
      'New carrier offer',
      route_label || ' has a new offer ready to compare.',
      new.request_id,
      '/requests/' || new.request_id || '/published',
      'offer-created:' || new.id
    );
  elsif new.state = 'accepted' and old.state is distinct from new.state then
    perform public.enqueue_notification(
      new.carrier_id,
      'offer_accepted',
      'Your offer was accepted',
      route_label || ' is now reserved for you.',
      new.request_id,
      '/deliveries/' || new.request_id,
      'offer-accepted:' || new.id
    );
  end if;

  return new;
end;
$$;

create trigger offers_notify_change
after insert or update of state on public.offers
for each row execute function public.notify_offer_change();

create or replace function public.notify_delivery_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  customer_id uuid;
  carrier_id uuid;
  route_label text;
  action_path text := '/deliveries/' || new.request_id;
begin
  select
    request.customer_id,
    assignment.carrier_id,
    request.pickup_town || ' → ' || request.destination_town
  into customer_id, carrier_id, route_label
  from public.delivery_requests request
  left join public.delivery_assignments assignment
    on assignment.request_id = request.id
  where request.id = new.request_id;

  if new.to_state = 'payment_required' then
    perform public.enqueue_notification(
      customer_id, 'payment_required', 'Protected payment required',
      'Complete payment to secure the carrier for ' || route_label || '.',
      new.request_id, action_path, 'delivery-payment:' || new.id
    );
  elsif new.to_state = 'accepted' then
    perform public.enqueue_notification(
      carrier_id, 'offer_accepted', 'Delivery confirmed',
      route_label || ' is confirmed and protected.',
      new.request_id, action_path, 'delivery-accepted:' || new.id
    );
  elsif new.to_state = 'ready_for_pickup' then
    perform public.enqueue_notification(
      carrier_id, 'collection_reminder', 'Ready for pickup',
      route_label || ' is ready. Check collection details before leaving.',
      new.request_id, action_path, 'delivery-ready:' || new.id
    );
  elsif new.to_state = 'collected' then
    perform public.enqueue_notification(
      customer_id, 'item_collected', 'Item collected',
      'Your ' || route_label || ' delivery is now with the carrier.',
      new.request_id, action_path, 'delivery-collected:' || new.id
    );
  elsif new.to_state = 'arriving' then
    perform public.enqueue_notification(
      customer_id, 'carrier_approaching', 'Carrier approaching',
      'Your carrier is approaching the destination for ' || route_label || '.',
      new.request_id, action_path, 'delivery-arriving:' || new.id
    );
  elsif new.to_state = 'delivered_pending_confirmation' then
    perform public.enqueue_notification(
      customer_id, 'delivery_completed', 'Confirm your delivery',
      route_label || ' has arrived. Review the proof and confirm delivery.',
      new.request_id, action_path, 'delivery-confirm:' || new.id
    );
  elsif new.to_state = 'completed' then
    perform public.enqueue_notification(
      customer_id, 'review_available', 'How did the carrier do?',
      'Your delivery is complete. Leave a blind review when you are ready.',
      new.request_id, '/reviews/' || new.request_id,
      'review-customer:' || new.id
    );
    perform public.enqueue_notification(
      carrier_id, 'review_available', 'Rate this customer',
      'The run is complete. Leave a blind review when you are ready.',
      new.request_id, '/reviews/' || new.request_id,
      'review-carrier:' || new.id
    );
  end if;

  return new;
end;
$$;

create trigger delivery_events_notify
after insert on public.delivery_events
for each row execute function public.notify_delivery_event();

create or replace function public.notify_dispute_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  customer_id uuid;
  carrier_id uuid;
  route_label text;
  action_path text := '/deliveries/' || new.request_id;
begin
  select
    request.customer_id,
    assignment.carrier_id,
    request.pickup_town || ' → ' || request.destination_town
  into customer_id, carrier_id, route_label
  from public.delivery_requests request
  left join public.delivery_assignments assignment
    on assignment.request_id = request.id
  where request.id = new.request_id;

  if tg_op = 'INSERT' then
    perform public.enqueue_notification(
      customer_id, 'dispute_update', 'Dispute opened',
      route_label || ' is under review. Protected payment is paused.',
      new.request_id, action_path, 'dispute-open-customer:' || new.id
    );
    perform public.enqueue_notification(
      carrier_id, 'dispute_update', 'Dispute opened',
      route_label || ' is under review. Add any evidence you hold.',
      new.request_id, action_path, 'dispute-open-carrier:' || new.id
    );
  elsif new.status = 'resolved' and old.status is distinct from new.status then
    perform public.enqueue_notification(
      customer_id, 'dispute_update', 'Dispute resolved',
      route_label || ' has a recorded resolution.',
      new.request_id, action_path, 'dispute-resolved-customer:' || new.id
    );
    perform public.enqueue_notification(
      carrier_id, 'dispute_update', 'Dispute resolved',
      route_label || ' has a recorded resolution.',
      new.request_id, action_path, 'dispute-resolved-carrier:' || new.id
    );
  end if;

  return new;
end;
$$;

create trigger dispute_cases_notify
after insert or update of status on public.dispute_cases
for each row execute function public.notify_dispute_change();

