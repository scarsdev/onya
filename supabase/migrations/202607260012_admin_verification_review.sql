-- Administrator-only carrier verification review. Every decision is applied
-- atomically and recorded in an immutable audit trail.

alter table public.carrier_verifications
  drop constraint carrier_verifications_status_check;

alter table public.carrier_verifications
  add constraint carrier_verifications_status_check
  check (
    status in (
      'not_started',
      'pending',
      'verified',
      'action_required',
      'rejected'
    )
  );

create or replace function public.is_current_user_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles role
    where role.user_id = (select auth.uid())
      and role.role = 'administrator'
  );
$$;

revoke all on function public.is_current_user_admin() from public;
grant execute on function public.is_current_user_admin() to authenticated;

create table public.carrier_verification_reviews (
  id uuid primary key default gen_random_uuid(),
  carrier_id uuid not null references public.profiles (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id),
  decision text not null
    check (decision in ('approved', 'replacement_requested', 'rejected')),
  document_type text
    check (
      document_type is null
      or document_type in (
        'identity',
        'driver_licence',
        'vehicle_insurance',
        'cold_chain'
      )
    ),
  note text not null check (char_length(note) between 1 and 1000),
  created_at timestamptz not null default now(),
  constraint replacement_request_targets_document check (
    (decision = 'replacement_requested' and document_type is not null)
    or (decision <> 'replacement_requested' and document_type is null)
  )
);

create index carrier_verification_reviews_carrier_created_idx
  on public.carrier_verification_reviews (carrier_id, created_at desc);

alter table public.carrier_verification_reviews enable row level security;

grant select on public.carrier_verification_reviews to authenticated;
revoke insert, update, delete on public.carrier_verification_reviews
  from authenticated;

create policy carrier_verification_reviews_select_admin
  on public.carrier_verification_reviews for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy carrier_verification_reviews_select_own
  on public.carrier_verification_reviews for select
  to authenticated
  using (carrier_id = (select auth.uid()));

create policy profiles_select_admin
  on public.profiles for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy roles_select_admin
  on public.user_roles for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy carrier_verifications_select_admin
  on public.carrier_verifications for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy carrier_verification_documents_select_admin
  on public.carrier_verification_documents for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy planned_trips_select_admin
  on public.planned_trips for select
  to authenticated
  using ((select public.is_current_user_admin()));

create policy carrier_verification_storage_select_admin
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'carrier-verification'
    and (select public.is_current_user_admin())
  );

create or replace function public.review_carrier_verification(
  p_carrier_id uuid,
  p_decision text,
  p_note text,
  p_document_type text default null
)
returns public.carrier_verifications
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_reviewer_id uuid := (select auth.uid());
  verification public.carrier_verifications;
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator role required';
  end if;

  if p_decision not in ('approved', 'replacement_requested', 'rejected') then
    raise exception 'Invalid verification decision';
  end if;

  if nullif(trim(p_note), '') is null or char_length(p_note) > 1000 then
    raise exception 'A reviewer note between 1 and 1000 characters is required';
  end if;

  select *
  into verification
  from public.carrier_verifications
  where carrier_id = p_carrier_id
  for update;

  if verification.carrier_id is null then
    raise exception 'Carrier verification was not found';
  end if;

  if p_decision = 'approved' then
    if (
      select count(distinct document.document_type)
      from public.carrier_verification_documents document
      where document.carrier_id = p_carrier_id
        and document.status in ('pending', 'approved')
        and (
          document.document_type = 'identity'
          or document.expires_on > current_date
        )
    ) <> 4 then
      raise exception 'All four current documents are required before approval';
    end if;

    update public.carrier_verification_documents
    set status = 'approved',
        review_note = p_note,
        reviewed_at = now()
    where carrier_id = p_carrier_id;

    update public.carrier_verifications
    set status = 'verified',
        verified_at = now(),
        review_note = p_note
    where carrier_id = p_carrier_id
    returning * into verification;
  elsif p_decision = 'replacement_requested' then
    if p_document_type not in (
      'identity',
      'driver_licence',
      'vehicle_insurance',
      'cold_chain'
    ) then
      raise exception 'Select a document for replacement';
    end if;

    update public.carrier_verification_documents
    set status = 'action_required',
        review_note = p_note,
        reviewed_at = now()
    where carrier_id = p_carrier_id
      and document_type = p_document_type;

    if not found then
      raise exception 'The selected document was not found';
    end if;

    update public.carrier_verifications
    set status = 'action_required',
        verified_at = null,
        review_note = p_note
    where carrier_id = p_carrier_id
    returning * into verification;
  else
    if p_document_type is not null then
      raise exception 'A rejected application cannot target one document';
    end if;

    update public.carrier_verifications
    set status = 'rejected',
        verified_at = null,
        review_note = p_note
    where carrier_id = p_carrier_id
    returning * into verification;
  end if;

  insert into public.carrier_verification_reviews (
    carrier_id,
    reviewer_id,
    decision,
    document_type,
    note
  ) values (
    p_carrier_id,
    current_reviewer_id,
    p_decision,
    p_document_type,
    trim(p_note)
  );

  return verification;
end;
$$;

revoke all on function public.review_carrier_verification(
  uuid,
  text,
  text,
  text
) from public;
grant execute on function public.review_carrier_verification(
  uuid,
  text,
  text,
  text
) to authenticated;
