-- Participant-visible proof of pickup and delivery conditions. Binary images
-- remain private in the existing request-evidence bucket; this table records
-- the auditable metadata and lifecycle stage.

create table public.delivery_evidence (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.delivery_requests (id) on delete cascade,
  uploader_id uuid not null references public.profiles (id),
  stage text not null check (stage in ('pickup', 'delivery')),
  evidence_type text not null check (evidence_type in ('photo', 'temperature')),
  storage_path text,
  temperature_c numeric(5, 2),
  note text check (note is null or char_length(note) <= 500),
  captured_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint delivery_evidence_payload_valid check (
    (
      evidence_type = 'photo'
      and storage_path is not null
      and temperature_c is null
    )
    or (
      evidence_type = 'temperature'
      and storage_path is null
      and temperature_c between -30 and 50
    )
  )
);

create index delivery_evidence_request_captured_idx
  on public.delivery_evidence (request_id, captured_at desc);

alter table public.delivery_evidence enable row level security;

grant select on public.delivery_evidence to authenticated;
revoke insert, update, delete on public.delivery_evidence from authenticated;

create or replace function public.is_current_user_delivery_participant(
  p_request_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.delivery_assignments assignment
    where assignment.request_id = p_request_id
      and (
        assignment.customer_id = (select auth.uid())
        or assignment.carrier_id = (select auth.uid())
      )
  );
$$;

revoke all on function public.is_current_user_delivery_participant(uuid) from public;
grant execute on function public.is_current_user_delivery_participant(uuid)
  to authenticated;

create policy delivery_evidence_select_involved
  on public.delivery_evidence for select
  to authenticated
  using (
    public.is_current_user_delivery_participant(request_id)
  );

create or replace function public.record_delivery_evidence(
  p_request_id uuid,
  p_stage text,
  p_evidence_type text,
  p_storage_path text default null,
  p_temperature_c numeric default null,
  p_note text default null
)
returns public.delivery_evidence
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  current_state public.delivery_state;
  evidence public.delivery_evidence;
begin
  if p_stage not in ('pickup', 'delivery') then
    raise exception 'Invalid evidence stage';
  end if;

  if p_evidence_type not in ('photo', 'temperature') then
    raise exception 'Invalid evidence type';
  end if;

  select request.state
    into current_state
    from public.delivery_assignments assignment
    join public.delivery_requests request on request.id = assignment.request_id
   where assignment.request_id = p_request_id
     and assignment.carrier_id = current_user_id;

  if current_state is null then
    raise exception 'Only the assigned carrier can record delivery evidence';
  end if;

  if p_stage = 'pickup'
     and current_state not in (
       'accepted',
       'ready_for_pickup',
       'collected',
       'in_transit',
       'arriving'
     ) then
    raise exception 'Pickup evidence is not available in this delivery state';
  end if;

  if p_stage = 'delivery'
     and current_state not in (
       'arriving',
       'delivered_pending_confirmation',
       'completed'
     ) then
    raise exception 'Delivery evidence is not available in this delivery state';
  end if;

  if p_evidence_type = 'photo' then
    if p_storage_path is null
       or p_storage_path not like
         current_user_id::text || '/' || p_request_id::text || '/delivery/%' then
      raise exception 'Invalid delivery evidence path';
    end if;

    if not exists (
      select 1
      from storage.objects object
      where object.bucket_id = 'request-evidence'
        and object.name = p_storage_path
    ) then
      raise exception 'Uploaded evidence file was not found';
    end if;
  elsif p_temperature_c is null or p_temperature_c not between -30 and 50 then
    raise exception 'Temperature must be between -30 and 50 degrees Celsius';
  end if;

  insert into public.delivery_evidence (
    request_id,
    uploader_id,
    stage,
    evidence_type,
    storage_path,
    temperature_c,
    note
  ) values (
    p_request_id,
    current_user_id,
    p_stage,
    p_evidence_type,
    p_storage_path,
    p_temperature_c,
    nullif(trim(p_note), '')
  )
  returning * into evidence;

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
    current_user_id,
    'delivery_evidence_added',
    current_state,
    current_state,
    jsonb_build_object(
      'evidence_id', evidence.id,
      'stage', evidence.stage,
      'evidence_type', evidence.evidence_type
    ),
    gen_random_uuid()
  );

  return evidence;
end;
$$;

revoke all on function public.record_delivery_evidence(
  uuid,
  text,
  text,
  text,
  numeric,
  text
) from public;
grant execute on function public.record_delivery_evidence(
  uuid,
  text,
  text,
  text,
  numeric,
  text
) to authenticated;

-- Allow either assigned participant to read carrier-uploaded proof. The first
-- two path segments remain uploader id and request id.
drop policy if exists request_evidence_select_involved on storage.objects;
create policy request_evidence_select_involved
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'request-evidence'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.is_current_user_delivery_participant(
        ((storage.foldername(name))[2])::uuid
      )
    )
  );

create policy request_evidence_delete_own_delivery_upload
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'request-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[3] = 'delivery'
    and exists (
      select 1
      from public.delivery_assignments assignment
      where assignment.request_id::text = (storage.foldername(name))[2]
        and assignment.carrier_id = (select auth.uid())
    )
    and not exists (
      select 1
      from public.delivery_evidence evidence
      where evidence.storage_path = name
    )
  );
