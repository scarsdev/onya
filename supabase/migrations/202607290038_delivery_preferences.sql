-- Customer handoff preferences remain private to delivery participants and are
-- intentionally stored on the request rather than in public marketplace cards.

alter table public.delivery_requests
  add column if not exists handoff_method text not null default 'hand_to_me'
    check (handoff_method in ('hand_to_me', 'leave_safely')),
  add column if not exists dropoff_location text
    check (
      dropoff_location is null
      or dropoff_location in (
        'doorstep',
        'reception',
        'loading_dock',
        'farm_gate',
        'security',
        'other'
      )
    ),
  add column if not exists delivery_instructions text not null default ''
    check (char_length(delivery_instructions) <= 500),
  add column if not exists contact_preference text not null default 'message'
    check (contact_preference in ('message', 'call', 'either')),
  add column if not exists delivery_photo_required boolean not null default true;

create or replace function public.save_request_delivery_preferences(
  p_request_id uuid,
  p_handoff_method text,
  p_dropoff_location text,
  p_delivery_instructions text,
  p_contact_preference text,
  p_photo_required boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
begin
  if p_handoff_method not in ('hand_to_me', 'leave_safely') then
    raise exception 'Choose a valid handoff method';
  end if;

  if p_handoff_method = 'leave_safely'
    and p_dropoff_location not in (
      'doorstep',
      'reception',
      'loading_dock',
      'farm_gate',
      'security',
      'other'
    )
  then
    raise exception 'Choose a safe drop location';
  end if;

  if p_contact_preference not in ('message', 'call', 'either') then
    raise exception 'Choose a valid contact preference';
  end if;

  update public.delivery_requests
     set handoff_method = p_handoff_method,
         dropoff_location = case
           when p_handoff_method = 'leave_safely' then p_dropoff_location
           else null
         end,
         delivery_instructions = left(trim(coalesce(p_delivery_instructions, '')), 500),
         contact_preference = p_contact_preference,
         delivery_photo_required = p_photo_required,
         updated_at = now()
   where id = p_request_id
     and customer_id = current_user_id
     and state = 'draft';

  if not found then
    raise exception 'Draft request was not found';
  end if;

  return p_request_id;
end;
$$;

revoke all on function public.save_request_delivery_preferences(
  uuid,
  text,
  text,
  text,
  text,
  boolean
) from public;
grant execute on function public.save_request_delivery_preferences(
  uuid,
  text,
  text,
  text,
  text,
  boolean
) to authenticated;

create or replace function public.get_request_delivery_preferences(
  p_request_id uuid
)
returns table (
  request_id uuid,
  handoff_method text,
  dropoff_location text,
  delivery_instructions text,
  contact_preference text,
  delivery_photo_required boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    request.id as request_id,
    request.handoff_method,
    request.dropoff_location,
    request.delivery_instructions,
    request.contact_preference,
    request.delivery_photo_required
  from public.delivery_requests request
  where request.id = p_request_id
    and (
      request.customer_id = (select auth.uid())
      or exists (
        select 1
        from public.delivery_assignments assignment
        where assignment.request_id = request.id
          and assignment.carrier_id = (select auth.uid())
      )
    );
$$;

revoke all on function public.get_request_delivery_preferences(uuid) from public;
grant execute on function public.get_request_delivery_preferences(uuid) to authenticated;
