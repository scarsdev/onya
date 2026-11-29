-- Administrator delivery oversight with least-privilege read access and an
-- immutable action log. Escalations update delivery state and audit records in
-- one transaction.

create table public.admin_delivery_actions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.delivery_requests (id) on delete cascade,
  administrator_id uuid not null references public.profiles (id),
  action_type text not null
    check (
      action_type in (
        'carrier_contacted',
        'customer_contacted',
        'note_added',
        'dispute_escalated'
      )
    ),
  note text not null check (char_length(trim(note)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index admin_delivery_actions_request_created_idx
  on public.admin_delivery_actions (request_id, created_at desc);

alter table public.admin_delivery_actions enable row level security;

grant select on public.admin_delivery_actions to authenticated;
revoke insert, update, delete on public.admin_delivery_actions
  from authenticated;

create policy admin_delivery_actions_select_admin
  on public.admin_delivery_actions for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy delivery_requests_select_admin
  on public.delivery_requests for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy delivery_items_select_admin
  on public.delivery_items for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy offers_select_admin
  on public.offers for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy delivery_events_select_admin
  on public.delivery_events for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy assignments_select_admin
  on public.delivery_assignments for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy payments_select_admin
  on public.protected_payments for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy delivery_verifications_select_admin
  on public.delivery_verifications for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy delivery_messages_select_admin
  on public.delivery_messages for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy delivery_locations_select_admin
  on public.current_delivery_locations for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy delivery_evidence_select_admin
  on public.delivery_evidence for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy reviews_select_admin
  on public.reviews for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy request_evidence_storage_select_admin
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'request-evidence'
    and (select public.is_current_user_admin())
  );

create or replace function public.record_admin_delivery_action(
  p_request_id uuid,
  p_action_type text,
  p_note text
)
returns public.admin_delivery_actions
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_administrator_id uuid := (select auth.uid());
  current_state public.delivery_state;
  action public.admin_delivery_actions;
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator role required';
  end if;

  if p_action_type not in (
    'carrier_contacted',
    'customer_contacted',
    'note_added',
    'dispute_escalated'
  ) then
    raise exception 'Invalid delivery action';
  end if;

  if nullif(trim(p_note), '') is null or char_length(p_note) > 1000 then
    raise exception 'An action note between 1 and 1000 characters is required';
  end if;

  select request.state
  into current_state
  from public.delivery_requests request
  where request.id = p_request_id
  for update;

  if current_state is null then
    raise exception 'Delivery was not found';
  end if;

  if p_action_type = 'dispute_escalated' then
    if current_state in ('completed', 'cancelled', 'disputed') then
      raise exception 'This delivery cannot be escalated from its current state';
    end if;

    update public.delivery_requests
    set state = 'disputed'
    where id = p_request_id;

    insert into public.delivery_events (
      request_id,
      actor_id,
      event_type,
      from_state,
      to_state,
      metadata,
      idempotency_key
    ) values (
      p_request_id,
      current_administrator_id,
      'admin_dispute_escalated',
      current_state,
      'disputed',
      jsonb_build_object('note', trim(p_note)),
      gen_random_uuid()
    );

    insert into public.delivery_messages (
      request_id,
      sender_id,
      message_type,
      body
    ) values (
      p_request_id,
      current_administrator_id,
      'system',
      'ONYA Operations escalated this delivery for dispute review.'
    );
  end if;

  insert into public.admin_delivery_actions (
    request_id,
    administrator_id,
    action_type,
    note
  ) values (
    p_request_id,
    current_administrator_id,
    p_action_type,
    trim(p_note)
  )
  returning * into action;

  return action;
end;
$$;

revoke all on function public.record_admin_delivery_action(uuid, text, text)
  from public;
grant execute on function public.record_admin_delivery_action(uuid, text, text)
  to authenticated;
