-- Carrier trust workflow. Documents stay private; marketplace surfaces may
-- expose only the final verified boolean.

create table public.carrier_verifications (
  carrier_id uuid primary key references public.profiles (id) on delete cascade,
  status text not null default 'not_started'
    check (status in ('not_started', 'pending', 'verified', 'action_required')),
  submitted_at timestamptz,
  verified_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger carrier_verifications_set_updated_at
before update on public.carrier_verifications
for each row execute function public.set_updated_at();

create table public.carrier_verification_documents (
  id uuid primary key default gen_random_uuid(),
  carrier_id uuid not null references public.profiles (id) on delete cascade,
  document_type text not null
    check (
      document_type in (
        'identity',
        'driver_licence',
        'vehicle_insurance',
        'cold_chain'
      )
    ),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'action_required', 'expired')),
  storage_path text not null,
  expires_on date,
  review_note text check (review_note is null or char_length(review_note) <= 1000),
  uploaded_at timestamptz not null default now(),
  reviewed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (carrier_id, document_type)
);

create trigger carrier_verification_documents_set_updated_at
before update on public.carrier_verification_documents
for each row execute function public.set_updated_at();

create index carrier_verification_documents_review_idx
  on public.carrier_verification_documents (status, updated_at)
  where status in ('pending', 'action_required');

alter table public.carrier_verifications enable row level security;
alter table public.carrier_verification_documents enable row level security;

grant select on public.carrier_verifications to authenticated;
grant select on public.carrier_verification_documents to authenticated;
revoke insert, update, delete on public.carrier_verifications from authenticated;
revoke insert, update, delete on public.carrier_verification_documents
  from authenticated;

create policy carrier_verifications_select_own
  on public.carrier_verifications for select
  to authenticated
  using (carrier_id = (select auth.uid()));

create policy carrier_verification_documents_select_own
  on public.carrier_verification_documents for select
  to authenticated
  using (carrier_id = (select auth.uid()));

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
) values (
  'carrier-verification',
  'carrier-verification',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy carrier_verification_insert_own
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'carrier-verification'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy carrier_verification_select_own
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'carrier-verification'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy carrier_verification_delete_unrecorded_own
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'carrier-verification'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (
      select 1
      from public.carrier_verification_documents document
      where document.storage_path = name
    )
  );

create or replace function public.save_carrier_verification_document(
  p_document_type text,
  p_storage_path text,
  p_expires_on date default null
)
returns public.carrier_verification_documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  document public.carrier_verification_documents;
begin
  if p_document_type not in (
    'identity',
    'driver_licence',
    'vehicle_insurance',
    'cold_chain'
  ) then
    raise exception 'Invalid verification document type';
  end if;

  if not exists (
    select 1
    from public.user_roles role
    where role.user_id = current_user_id
      and role.role = 'carrier'
  ) then
    raise exception 'Carrier role required';
  end if;

  if p_storage_path not like
    current_user_id::text || '/' || p_document_type || '/%' then
    raise exception 'Invalid verification document path';
  end if;

  if not exists (
    select 1
    from storage.objects object
    where object.bucket_id = 'carrier-verification'
      and object.name = p_storage_path
  ) then
    raise exception 'Uploaded verification document was not found';
  end if;

  if p_document_type <> 'identity'
     and (p_expires_on is null or p_expires_on <= current_date) then
    raise exception 'A future expiry date is required';
  end if;

  insert into public.carrier_verifications (carrier_id)
  values (current_user_id)
  on conflict (carrier_id) do update
  set status = case
        when carrier_verifications.status = 'verified'
          then 'action_required'
        else carrier_verifications.status
      end,
      submitted_at = null,
      verified_at = null;

  insert into public.carrier_verification_documents (
    carrier_id,
    document_type,
    status,
    storage_path,
    expires_on,
    review_note,
    reviewed_at
  ) values (
    current_user_id,
    p_document_type,
    'pending',
    p_storage_path,
    p_expires_on,
    null,
    null
  )
  on conflict (carrier_id, document_type) do update
  set status = 'pending',
      storage_path = excluded.storage_path,
      expires_on = excluded.expires_on,
      review_note = null,
      uploaded_at = now(),
      reviewed_at = null
  returning * into document;

  return document;
end;
$$;

revoke all on function public.save_carrier_verification_document(
  text,
  text,
  date
) from public;
grant execute on function public.save_carrier_verification_document(
  text,
  text,
  date
) to authenticated;

create or replace function public.submit_carrier_verification()
returns public.carrier_verifications
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  verification public.carrier_verifications;
begin
  if (
    select count(distinct document.document_type)
    from public.carrier_verification_documents document
    where document.carrier_id = current_user_id
      and document.status in ('pending', 'approved')
      and (
        document.document_type = 'identity'
        or document.expires_on > current_date
      )
  ) <> 4 then
    raise exception 'Upload all four current verification documents first';
  end if;

  insert into public.carrier_verifications (
    carrier_id,
    status,
    submitted_at,
    verified_at,
    review_note
  ) values (
    current_user_id,
    'pending',
    now(),
    null,
    null
  )
  on conflict (carrier_id) do update
  set status = 'pending',
      submitted_at = now(),
      verified_at = null,
      review_note = null
  returning * into verification;

  return verification;
end;
$$;

revoke all on function public.submit_carrier_verification() from public;
grant execute on function public.submit_carrier_verification()
  to authenticated;

create or replace function public.is_carrier_verified(
  p_carrier_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.carrier_verifications verification
    where verification.carrier_id = p_carrier_id
      and verification.status = 'verified'
      and not exists (
        select 1
        from public.carrier_verification_documents document
        where document.carrier_id = p_carrier_id
          and document.document_type <> 'identity'
          and document.expires_on <= current_date
      )
  );
$$;

revoke all on function public.is_carrier_verified(uuid) from public;
grant execute on function public.is_carrier_verified(uuid) to authenticated;
