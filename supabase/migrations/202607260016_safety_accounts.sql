create table public.account_restrictions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  restriction_type text not null default 'suspension'
    check (restriction_type = 'suspension'),
  reason_code text not null
    check (
      reason_code in (
        'safety_risk',
        'fraud_risk',
        'prohibited_item',
        'harassment',
        'payment_risk',
        'repeated_cancellations',
        'verification_failure',
        'other'
      )
    ),
  note text not null check (char_length(trim(note)) between 5 and 1000),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  created_by uuid not null references public.profiles (id),
  lifted_at timestamptz,
  lifted_by uuid references public.profiles (id),
  lifted_note text check (
    lifted_note is null or char_length(trim(lifted_note)) between 5 and 1000
  ),
  created_at timestamptz not null default now(),
  check (expires_at is null or expires_at > starts_at),
  check (
    (lifted_at is null and lifted_by is null and lifted_note is null)
    or (lifted_at is not null and lifted_by is not null and lifted_note is not null)
  )
);

create unique index account_restrictions_one_open_idx
  on public.account_restrictions (user_id)
  where lifted_at is null;
create index account_restrictions_user_created_idx
  on public.account_restrictions (user_id, created_at desc);
create index account_restrictions_active_idx
  on public.account_restrictions (user_id, expires_at)
  where lifted_at is null;

create table public.review_moderation_actions (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews (id) on delete cascade,
  previous_publication_state text not null
    check (previous_publication_state in ('pending', 'published')),
  reason text not null check (char_length(trim(reason)) between 5 and 1000),
  hidden_by uuid not null references public.profiles (id),
  hidden_at timestamptz not null default now(),
  restored_by uuid references public.profiles (id),
  restored_at timestamptz,
  restore_note text check (
    restore_note is null or char_length(trim(restore_note)) between 5 and 1000
  ),
  check (
    (restored_at is null and restored_by is null and restore_note is null)
    or (restored_at is not null and restored_by is not null and restore_note is not null)
  )
);

create unique index review_moderation_one_active_idx
  on public.review_moderation_actions (review_id)
  where restored_at is null;
create index review_moderation_review_hidden_idx
  on public.review_moderation_actions (review_id, hidden_at desc);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  administrator_id uuid not null references public.profiles (id),
  action_type text not null
    check (
      action_type in (
        'account_suspended',
        'account_restored',
        'review_hidden',
        'review_restored'
      )
    ),
  target_user_id uuid references public.profiles (id),
  target_review_id uuid references public.reviews (id) on delete set null,
  note text not null check (char_length(trim(note)) between 5 and 1000),
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  check (target_user_id is not null or target_review_id is not null)
);

create index audit_logs_target_user_created_idx
  on public.audit_logs (target_user_id, created_at desc)
  where target_user_id is not null;
create index audit_logs_target_review_created_idx
  on public.audit_logs (target_review_id, created_at desc)
  where target_review_id is not null;
create index audit_logs_created_idx on public.audit_logs (created_at desc);

alter table public.account_restrictions enable row level security;
alter table public.review_moderation_actions enable row level security;
alter table public.audit_logs enable row level security;

grant select on public.account_restrictions to authenticated;
grant select on public.review_moderation_actions to authenticated;
grant select on public.audit_logs to authenticated;
revoke insert, update, delete on public.account_restrictions from authenticated;
revoke insert, update, delete on public.review_moderation_actions from authenticated;
revoke insert, update, delete on public.audit_logs from authenticated;

create policy account_restrictions_select_admin
  on public.account_restrictions for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy account_restrictions_select_own
  on public.account_restrictions for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy review_moderation_select_admin
  on public.review_moderation_actions for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy audit_logs_select_admin
  on public.audit_logs for select
  to authenticated
  using ((select public.is_current_user_admin()));

create or replace function public.is_account_active(
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id is not null
    and not exists (
      select 1
      from public.account_restrictions restriction
      where restriction.user_id = p_user_id
        and restriction.lifted_at is null
        and (
          restriction.expires_at is null
          or restriction.expires_at > now()
        )
    );
$$;

revoke all on function public.is_account_active(uuid) from public;
grant execute on function public.is_account_active(uuid) to authenticated;

create or replace function public.enforce_active_account_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null or public.is_current_user_admin() then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if not public.is_account_active(current_user_id) then
    raise exception 'Account is suspended. Contact ONYA support.';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_active_account_mutation() from public;

do $$
declare
  target_table text;
begin
  foreach target_table in array array[
    'delivery_requests',
    'delivery_items',
    'planned_trips',
    'offers',
    'delivery_assignments',
    'delivery_events',
    'delivery_verifications',
    'delivery_messages',
    'delivery_evidence',
    'current_delivery_locations',
    'protected_payments',
    'reviews',
    'carrier_verifications',
    'carrier_verification_documents'
  ]
  loop
    execute format(
      'create trigger %I before insert or update or delete on public.%I for each row execute function public.enforce_active_account_mutation()',
      target_table || '_enforce_active_account',
      target_table
    );
  end loop;
end;
$$;

drop policy carrier_verification_insert_own on storage.objects;
create policy carrier_verification_insert_own
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'carrier-verification'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.is_account_active())
  );

drop policy request_evidence_insert_own on storage.objects;
create policy request_evidence_insert_own
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'request-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.is_account_active())
  );

create or replace function public.suspend_account(
  p_user_id uuid,
  p_reason_code text,
  p_note text,
  p_expires_at timestamptz default null
)
returns public.account_restrictions
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_administrator_id uuid := (select auth.uid());
  restriction public.account_restrictions;
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator role required';
  end if;

  if p_user_id = current_administrator_id then
    raise exception 'Administrators cannot suspend their own account';
  end if;

  if exists (
    select 1
    from public.user_roles role
    where role.user_id = p_user_id
      and role.role = 'administrator'
  ) then
    raise exception 'Administrator accounts require a separate access-control process';
  end if;

  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Account was not found';
  end if;

  if p_reason_code not in (
    'safety_risk',
    'fraud_risk',
    'prohibited_item',
    'harassment',
    'payment_risk',
    'repeated_cancellations',
    'verification_failure',
    'other'
  ) then
    raise exception 'Invalid suspension reason';
  end if;

  if nullif(trim(p_note), '') is null or char_length(trim(p_note)) < 5
    or char_length(p_note) > 1000 then
    raise exception 'A suspension note between 5 and 1000 characters is required';
  end if;

  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'Suspension expiry must be in the future';
  end if;

  update public.account_restrictions
  set lifted_at = now(),
      lifted_by = current_administrator_id,
      lifted_note = 'Expired restriction closed before a new suspension.'
  where user_id = p_user_id
    and lifted_at is null
    and expires_at <= now();

  if not public.is_account_active(p_user_id) then
    raise exception 'Account is already suspended';
  end if;

  insert into public.account_restrictions (
    user_id,
    reason_code,
    note,
    expires_at,
    created_by
  )
  values (
    p_user_id,
    p_reason_code,
    trim(p_note),
    p_expires_at,
    current_administrator_id
  )
  returning * into restriction;

  insert into public.audit_logs (
    administrator_id,
    action_type,
    target_user_id,
    note,
    metadata
  )
  values (
    current_administrator_id,
    'account_suspended',
    p_user_id,
    trim(p_note),
    jsonb_build_object(
      'reason_code', p_reason_code,
      'expires_at', p_expires_at
    )
  );

  perform public.enqueue_notification(
    p_user_id,
    'system',
    'Account access paused',
    'ONYA Operations paused marketplace actions on your account. Contact support for details.',
    null,
    '/policies',
    'account-suspended:' || restriction.id
  );

  return restriction;
end;
$$;

create or replace function public.restore_account(
  p_user_id uuid,
  p_note text
)
returns public.account_restrictions
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_administrator_id uuid := (select auth.uid());
  restriction public.account_restrictions;
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator role required';
  end if;

  if nullif(trim(p_note), '') is null or char_length(trim(p_note)) < 5
    or char_length(p_note) > 1000 then
    raise exception 'A restoration note between 5 and 1000 characters is required';
  end if;

  select *
  into restriction
  from public.account_restrictions
  where user_id = p_user_id
    and lifted_at is null
  for update;

  if restriction.id is null then
    raise exception 'Account does not have an open restriction';
  end if;

  update public.account_restrictions
  set lifted_at = now(),
      lifted_by = current_administrator_id,
      lifted_note = trim(p_note)
  where id = restriction.id
  returning * into restriction;

  insert into public.audit_logs (
    administrator_id,
    action_type,
    target_user_id,
    note,
    metadata
  )
  values (
    current_administrator_id,
    'account_restored',
    p_user_id,
    trim(p_note),
    jsonb_build_object('restriction_id', restriction.id)
  );

  perform public.enqueue_notification(
    p_user_id,
    'system',
    'Account access restored',
    'ONYA Operations restored marketplace actions on your account.',
    null,
    '/',
    'account-restored:' || restriction.id
  );

  return restriction;
end;
$$;

create or replace function public.hide_review(
  p_review_id uuid,
  p_reason text
)
returns public.reviews
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_administrator_id uuid := (select auth.uid());
  target_review public.reviews;
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator role required';
  end if;

  if nullif(trim(p_reason), '') is null or char_length(trim(p_reason)) < 5
    or char_length(p_reason) > 1000 then
    raise exception 'A moderation reason between 5 and 1000 characters is required';
  end if;

  select *
  into target_review
  from public.reviews
  where id = p_review_id
  for update;

  if target_review.id is null then
    raise exception 'Review was not found';
  end if;

  if target_review.publication_state = 'hidden' then
    raise exception 'Review is already hidden';
  end if;

  insert into public.review_moderation_actions (
    review_id,
    previous_publication_state,
    reason,
    hidden_by
  )
  values (
    target_review.id,
    target_review.publication_state,
    trim(p_reason),
    current_administrator_id
  );

  update public.reviews
  set publication_state = 'hidden'
  where id = target_review.id
  returning * into target_review;

  insert into public.audit_logs (
    administrator_id,
    action_type,
    target_user_id,
    target_review_id,
    note
  )
  values (
    current_administrator_id,
    'review_hidden',
    target_review.reviewee_id,
    target_review.id,
    trim(p_reason)
  );

  return target_review;
end;
$$;

create or replace function public.restore_review(
  p_review_id uuid,
  p_note text
)
returns public.reviews
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_administrator_id uuid := (select auth.uid());
  moderation public.review_moderation_actions;
  target_review public.reviews;
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator role required';
  end if;

  if nullif(trim(p_note), '') is null or char_length(trim(p_note)) < 5
    or char_length(p_note) > 1000 then
    raise exception 'A restoration note between 5 and 1000 characters is required';
  end if;

  select *
  into moderation
  from public.review_moderation_actions
  where review_id = p_review_id
    and restored_at is null
  for update;

  if moderation.id is null then
    raise exception 'Review does not have active moderation';
  end if;

  update public.reviews
  set publication_state = moderation.previous_publication_state
  where id = p_review_id
  returning * into target_review;

  update public.review_moderation_actions
  set restored_by = current_administrator_id,
      restored_at = now(),
      restore_note = trim(p_note)
  where id = moderation.id;

  insert into public.audit_logs (
    administrator_id,
    action_type,
    target_user_id,
    target_review_id,
    note,
    metadata
  )
  values (
    current_administrator_id,
    'review_restored',
    target_review.reviewee_id,
    target_review.id,
    trim(p_note),
    jsonb_build_object(
      'publication_state', moderation.previous_publication_state
    )
  );

  return target_review;
end;
$$;

revoke all on function public.suspend_account(uuid, text, text, timestamptz)
  from public;
grant execute on function public.suspend_account(uuid, text, text, timestamptz)
  to authenticated;
revoke all on function public.restore_account(uuid, text) from public;
grant execute on function public.restore_account(uuid, text) to authenticated;
revoke all on function public.hide_review(uuid, text) from public;
grant execute on function public.hide_review(uuid, text) to authenticated;
revoke all on function public.restore_review(uuid, text) from public;
grant execute on function public.restore_review(uuid, text) to authenticated;
