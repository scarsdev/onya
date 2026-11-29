-- Carriers can correct their own delivery evidence without silently rewriting
-- the audit trail. Every change is recorded as a delivery event. Required
-- handoff proof and completed waypoint proof cannot be removed unless another
-- photo already satisfies the handoff requirement.

create or replace function public.update_delivery_evidence(
  p_evidence_id uuid,
  p_note text default null,
  p_temperature_c numeric default null
)
returns public.delivery_evidence
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  current_state public.delivery_state;
  previous_evidence public.delivery_evidence;
  updated_evidence public.delivery_evidence;
begin
  select evidence.*
    into previous_evidence
    from public.delivery_evidence evidence
    join public.delivery_assignments assignment
      on assignment.request_id = evidence.request_id
     and assignment.carrier_id = current_user_id
   where evidence.id = p_evidence_id
     and evidence.uploader_id = current_user_id;

  if previous_evidence.id is null then
    raise exception 'Only the carrier who added this proof can edit it';
  end if;

  select request.state
    into current_state
    from public.delivery_requests request
   where request.id = previous_evidence.request_id;

  if previous_evidence.evidence_type = 'signature' then
    raise exception 'Recipient signatures cannot be edited';
  end if;

  if p_note is not null and char_length(trim(p_note)) > 500 then
    raise exception 'Evidence notes cannot exceed 500 characters';
  end if;

  if previous_evidence.evidence_type = 'temperature'
     and (p_temperature_c is null or p_temperature_c not between -30 and 50)
  then
    raise exception 'Temperature must be between -30 and 50 degrees Celsius';
  end if;

  update public.delivery_evidence
     set note = nullif(trim(p_note), ''),
         temperature_c = case
           when previous_evidence.evidence_type = 'temperature'
             then p_temperature_c
           else null
         end
   where id = previous_evidence.id
  returning * into updated_evidence;

  insert into public.delivery_events (
    request_id,
    actor_id,
    event_type,
    from_state,
    to_state,
    metadata,
    idempotency_key
  ) values (
    updated_evidence.request_id,
    current_user_id,
    'delivery_evidence_updated',
    current_state,
    current_state,
    jsonb_build_object(
      'evidence_id', updated_evidence.id,
      'stage', updated_evidence.stage,
      'evidence_type', updated_evidence.evidence_type,
      'previous_temperature_c', previous_evidence.temperature_c,
      'temperature_c', updated_evidence.temperature_c,
      'note_changed', previous_evidence.note is distinct from updated_evidence.note
    ),
    gen_random_uuid()
  );

  return updated_evidence;
end;
$$;

revoke all on function public.update_delivery_evidence(uuid, text, numeric)
  from public;
grant execute on function public.update_delivery_evidence(uuid, text, numeric)
  to authenticated;

create or replace function public.remove_delivery_evidence(
  p_evidence_id uuid
)
returns public.delivery_evidence
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  current_state public.delivery_state;
  evidence_to_remove public.delivery_evidence;
  removed_evidence public.delivery_evidence;
  needs_replacement boolean := false;
begin
  select evidence.*
    into evidence_to_remove
    from public.delivery_evidence evidence
    join public.delivery_assignments assignment
      on assignment.request_id = evidence.request_id
     and assignment.carrier_id = current_user_id
   where evidence.id = p_evidence_id
     and evidence.uploader_id = current_user_id;

  if evidence_to_remove.id is null then
    raise exception 'Only the carrier who added this proof can remove it';
  end if;

  select request.state
    into current_state
    from public.delivery_requests request
   where request.id = evidence_to_remove.request_id;

  if evidence_to_remove.evidence_type = 'signature' then
    raise exception 'Recipient signatures cannot be removed';
  end if;

  if evidence_to_remove.waypoint_id is not null
     and exists (
       select 1
         from public.delivery_waypoint_progress progress
        where progress.proof_evidence_id = evidence_to_remove.id
     )
  then
    raise exception 'This photo completed a route stop and cannot be removed';
  end if;

  needs_replacement := evidence_to_remove.evidence_type = 'photo'
    and (
      (
        evidence_to_remove.stage = 'pickup'
        and current_state in (
          'collected',
          'in_transit',
          'arriving',
          'delivered_pending_confirmation',
          'completed'
        )
      )
      or (
        evidence_to_remove.stage = 'delivery'
        and current_state in ('delivered_pending_confirmation', 'completed')
      )
    );

  if needs_replacement and not exists (
    select 1
      from public.delivery_evidence replacement
     where replacement.request_id = evidence_to_remove.request_id
       and replacement.stage = evidence_to_remove.stage
       and replacement.evidence_type = 'photo'
       and replacement.id <> evidence_to_remove.id
  ) then
    raise exception 'Add a replacement % photo before removing this one',
      evidence_to_remove.stage;
  end if;

  delete from public.delivery_evidence
   where id = evidence_to_remove.id
  returning * into removed_evidence;

  insert into public.delivery_events (
    request_id,
    actor_id,
    event_type,
    from_state,
    to_state,
    metadata,
    idempotency_key
  ) values (
    removed_evidence.request_id,
    current_user_id,
    'delivery_evidence_removed',
    current_state,
    current_state,
    jsonb_build_object(
      'evidence_id', removed_evidence.id,
      'stage', removed_evidence.stage,
      'evidence_type', removed_evidence.evidence_type,
      'had_note', removed_evidence.note is not null,
      'storage_path', removed_evidence.storage_path
    ),
    gen_random_uuid()
  );

  return removed_evidence;
end;
$$;

revoke all on function public.remove_delivery_evidence(uuid) from public;
grant execute on function public.remove_delivery_evidence(uuid)
  to authenticated;
