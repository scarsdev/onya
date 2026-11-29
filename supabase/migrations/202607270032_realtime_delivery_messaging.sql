alter table public.notifications
  drop constraint notifications_notification_type_check;

alter table public.notifications
  add constraint notifications_notification_type_check check (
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
      'business_run_ready',
      'delivery_message',
      'system'
    )
  );

create table public.delivery_message_reads (
  request_id uuid not null
    references public.delivery_requests (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (request_id, user_id)
);

alter table public.delivery_message_reads enable row level security;

revoke all on public.delivery_message_reads from anon;
revoke insert, update, delete on public.delivery_message_reads
  from authenticated;
grant select on public.delivery_message_reads to authenticated;

create policy delivery_message_reads_select_involved
  on public.delivery_message_reads for select
  to authenticated
  using (
    public.is_current_user_delivery_participant(request_id)
  );

create or replace function public.mark_delivery_conversation_read(
  p_request_id uuid
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  read_at timestamptz := now();
begin
  if not public.is_delivery_participant(
    p_request_id,
    (select auth.uid())
  ) then
    raise exception 'Delivery not found or not authorised';
  end if;

  insert into public.delivery_message_reads (
    request_id,
    user_id,
    last_read_at
  ) values (
    p_request_id,
    (select auth.uid()),
    read_at
  )
  on conflict (request_id, user_id) do update
  set last_read_at = excluded.last_read_at;

  return read_at;
end;
$$;

revoke all on function public.mark_delivery_conversation_read(uuid)
  from public;
grant execute on function public.mark_delivery_conversation_read(uuid)
  to authenticated;

create or replace function public.notify_delivery_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipient_id uuid;
  sender_name text;
begin
  if new.message_type <> 'user' or new.sender_id is null then
    return new;
  end if;

  select
    case
      when assignment.customer_id = new.sender_id
        then assignment.carrier_id
      else assignment.customer_id
    end,
    sender.full_name
  into recipient_id, sender_name
  from public.delivery_assignments assignment
  join public.profiles sender on sender.id = new.sender_id
  where assignment.request_id = new.request_id
    and new.sender_id in (assignment.customer_id, assignment.carrier_id);

  if recipient_id is not null then
    perform public.enqueue_notification(
      recipient_id,
      'delivery_message',
      'Message from ' || sender_name,
      'Open ONYA to read the private delivery message.',
      new.request_id,
      '/deliveries/' || new.request_id,
      'delivery-message:' || new.id
    );
  end if;

  return new;
end;
$$;

create trigger delivery_messages_notify_recipient
after insert on public.delivery_messages
for each row execute function public.notify_delivery_message();

do $$
begin
  alter publication supabase_realtime
    add table public.delivery_messages;
exception
  when duplicate_object then null;
end
$$;
