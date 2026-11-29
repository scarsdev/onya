-- A delivery handoff now carries recipient signature evidence in the same
-- participant-private evidence store as photos. The final handoff requires
-- both a delivery photo and a signature before the single-use code can move
-- the request forward.

alter table public.delivery_evidence
  drop constraint delivery_evidence_evidence_type_check,
  drop constraint delivery_evidence_payload_valid;

alter table public.delivery_evidence
  add constraint delivery_evidence_evidence_type_check
    check (evidence_type in ('photo', 'temperature', 'signature')),
  add constraint delivery_evidence_payload_valid check (
    (
      evidence_type in ('photo', 'signature')
      and storage_path is not null
      and temperature_c is null
    )
    or (
      evidence_type = 'temperature'
      and storage_path is null
      and temperature_c between -30 and 50
    )
  );

create or replace function public.record_delivery_signature(
  p_request_id uuid,
  p_storage_path text,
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
  select request.state
    into current_state
    from public.delivery_assignments assignment
    join public.delivery_requests request on request.id = assignment.request_id
   where assignment.request_id = p_request_id
     and assignment.carrier_id = current_user_id;

  if current_state not in (
    'arriving',
    'delivered_pending_confirmation',
    'completed'
  ) then
    raise exception 'Recipient signature is not available in this delivery state';
  end if;

  if p_storage_path is null
     or p_storage_path not like
       current_user_id::text || '/' || p_request_id::text ||
       '/delivery/delivery/%' then
    raise exception 'Invalid delivery signature path';
  end if;

  if not exists (
    select 1
      from storage.objects object
     where object.bucket_id = 'request-evidence'
       and object.name = p_storage_path
  ) then
    raise exception 'Uploaded signature file was not found';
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
    'delivery',
    'signature',
    p_storage_path,
    null,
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

revoke all on function public.record_delivery_signature(uuid, text, text)
  from public;
grant execute on function public.record_delivery_signature(uuid, text, text)
  to authenticated;

create or replace function public.require_delivery_photo_before_handoff()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  required_stage text;
begin
  required_stage := case
    when new.state = 'collected' then 'pickup'
    when new.state = 'delivered_pending_confirmation' then 'delivery'
    else null
  end;

  if old.state is distinct from new.state
    and required_stage is not null
    and not exists (
      select 1
        from public.delivery_evidence evidence
        join public.delivery_assignments assignment
          on assignment.request_id = evidence.request_id
         and assignment.carrier_id = evidence.uploader_id
       where evidence.request_id = new.id
         and evidence.stage = required_stage
         and evidence.evidence_type = 'photo'
    )
  then
    raise exception '% photo proof is required before handoff',
      initcap(required_stage);
  end if;

  if old.state is distinct from new.state
    and new.state = 'delivered_pending_confirmation'
    and not exists (
      select 1
        from public.delivery_evidence evidence
        join public.delivery_assignments assignment
          on assignment.request_id = evidence.request_id
         and assignment.carrier_id = evidence.uploader_id
       where evidence.request_id = new.id
         and evidence.stage = 'delivery'
         and evidence.evidence_type = 'signature'
    )
  then
    raise exception 'Recipient signature is required before delivery handoff';
  end if;

  return new;
end;
$$;
