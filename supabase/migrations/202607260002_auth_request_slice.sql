alter table public.delivery_requests
  alter column pickup_town drop not null,
  alter column pickup_postcode drop not null,
  alter column destination_town drop not null,
  alter column destination_postcode drop not null;

alter table public.delivery_requests
  add constraint published_request_has_route check (
    state = 'draft'
    or (
      pickup_town is not null
      and pickup_postcode is not null
      and destination_town is not null
      and destination_postcode is not null
      and earliest_pickup_at is not null
      and delivery_deadline_at is not null
      and proposed_bounty_cents is not null
    )
  );

create index if not exists offers_planned_trip_idx
  on public.offers (planned_trip_id)
  where planned_trip_id is not null;
create index if not exists delivery_events_actor_idx
  on public.delivery_events (actor_id)
  where actor_id is not null;
create index if not exists feature_flags_updated_by_idx
  on public.feature_flags (updated_by)
  where updated_by is not null;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  accepted_at timestamptz;
begin
  accepted_at := coalesce(
    (new.raw_user_meta_data ->> 'policies_accepted_at')::timestamptz,
    new.created_at,
    now()
  );

  insert into public.profiles (
    id,
    full_name,
    home_town,
    postcode,
    terms_accepted_at,
    privacy_accepted_at,
    prohibited_items_accepted_at
  ) values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), 'New ONYA member'),
    coalesce(nullif(new.raw_user_meta_data ->> 'home_town', ''), 'Not set'),
    coalesce(nullif(new.raw_user_meta_data ->> 'postcode', ''), '0000'),
    accepted_at,
    accepted_at,
    accepted_at
  )
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role)
  values (new.id, 'customer')
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

create or replace function public.save_request_item_draft(
  p_request_id uuid,
  p_name text,
  p_description text,
  p_category public.item_category,
  p_quantity numeric,
  p_quantity_unit text,
  p_weight_kg numeric,
  p_declared_value_cents integer,
  p_fragile boolean,
  p_temperature_controlled boolean,
  p_minimum_temperature_c numeric default null,
  p_maximum_temperature_c numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  draft_id uuid;
  item_id uuid;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_request_id is null then
    insert into public.delivery_requests (customer_id, state)
    values (current_user_id, 'draft')
    returning id into draft_id;
  else
    select request.id
      into draft_id
      from public.delivery_requests request
     where request.id = p_request_id
       and request.customer_id = current_user_id
       and request.state = 'draft'
     for update;

    if draft_id is null then
      raise exception 'Draft request not found';
    end if;
  end if;

  select item.id
    into item_id
    from public.delivery_items item
   where item.request_id = draft_id
   order by item.created_at
   limit 1;

  if item_id is null then
    insert into public.delivery_items (
      request_id,
      name,
      description,
      category,
      quantity,
      quantity_unit,
      approximate_weight_kg,
      declared_value_cents,
      fragile,
      temperature_controlled,
      minimum_temperature_c,
      maximum_temperature_c
    ) values (
      draft_id,
      p_name,
      nullif(trim(p_description), ''),
      p_category,
      p_quantity,
      p_quantity_unit,
      p_weight_kg,
      p_declared_value_cents,
      p_fragile,
      p_temperature_controlled,
      p_minimum_temperature_c,
      p_maximum_temperature_c
    );
  else
    update public.delivery_items
       set name = p_name,
           description = nullif(trim(p_description), ''),
           category = p_category,
           quantity = p_quantity,
           quantity_unit = p_quantity_unit,
           approximate_weight_kg = p_weight_kg,
           declared_value_cents = p_declared_value_cents,
           fragile = p_fragile,
           temperature_controlled = p_temperature_controlled,
           minimum_temperature_c = p_minimum_temperature_c,
           maximum_temperature_c = p_maximum_temperature_c
     where id = item_id;
  end if;

  return draft_id;
end;
$$;

create or replace function public.publish_owned_request(
  p_request_id uuid,
  p_pickup_town text,
  p_pickup_postcode text,
  p_destination_town text,
  p_destination_postcode text,
  p_earliest_pickup_at timestamptz,
  p_delivery_deadline_at timestamptz,
  p_bounty_cents integer,
  p_required_vehicle_type public.vehicle_type,
  p_declaration_accepted boolean
)
returns public.delivery_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  updated_request public.delivery_requests;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not p_declaration_accepted then
    raise exception 'Contents declaration must be accepted';
  end if;

  if p_delivery_deadline_at <= p_earliest_pickup_at then
    raise exception 'Delivery deadline must be after pickup';
  end if;

  if not exists (
    select 1
      from public.delivery_items item
     where item.request_id = p_request_id
  ) then
    raise exception 'At least one item is required';
  end if;

  update public.delivery_requests
     set pickup_town = trim(p_pickup_town),
         pickup_postcode = trim(p_pickup_postcode),
         destination_town = trim(p_destination_town),
         destination_postcode = trim(p_destination_postcode),
         earliest_pickup_at = p_earliest_pickup_at,
         delivery_deadline_at = p_delivery_deadline_at,
         proposed_bounty_cents = p_bounty_cents,
         required_vehicle_type = p_required_vehicle_type,
         declaration_accepted_at = now()
   where id = p_request_id
     and customer_id = current_user_id
     and state = 'draft'
   returning * into updated_request;

  if updated_request.id is null then
    raise exception 'Draft request not found';
  end if;

  return public.transition_owned_request(
    p_request_id,
    'open',
    jsonb_build_object('source', 'customer_publish'),
    gen_random_uuid()
  );
end;
$$;

revoke all on function public.save_request_item_draft(
  uuid, text, text, public.item_category, numeric, text, numeric, integer,
  boolean, boolean, numeric, numeric
) from public;
grant execute on function public.save_request_item_draft(
  uuid, text, text, public.item_category, numeric, text, numeric, integer,
  boolean, boolean, numeric, numeric
) to authenticated;

revoke all on function public.publish_owned_request(
  uuid, text, text, text, text, timestamptz, timestamptz, integer,
  public.vehicle_type, boolean
) from public;
grant execute on function public.publish_owned_request(
  uuid, text, text, text, text, timestamptz, timestamptz, integer,
  public.vehicle_type, boolean
) to authenticated;

revoke all on public.profiles, public.user_roles, public.delivery_requests,
  public.delivery_items, public.planned_trips, public.offers,
  public.delivery_events, public.feature_flags from anon;

grant select, insert, update on public.profiles, public.user_roles,
  public.delivery_requests, public.delivery_items, public.planned_trips,
  public.offers to authenticated;
grant delete on public.user_roles, public.delivery_requests,
  public.delivery_items, public.planned_trips to authenticated;
grant select on public.delivery_events to authenticated;

drop policy if exists profiles_select_own on public.profiles;
drop policy if exists profiles_insert_own on public.profiles;
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_insert_own on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists roles_select_own on public.user_roles;
drop policy if exists roles_insert_own_non_admin on public.user_roles;
drop policy if exists roles_delete_own_non_admin on public.user_roles;
create policy roles_select_own on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()));
create policy roles_insert_own_non_admin on public.user_roles for insert to authenticated
  with check (user_id = (select auth.uid()) and role <> 'administrator');
create policy roles_delete_own_non_admin on public.user_roles for delete to authenticated
  using (user_id = (select auth.uid()) and role <> 'administrator');

drop policy if exists requests_select_own on public.delivery_requests;
drop policy if exists requests_insert_own_draft on public.delivery_requests;
drop policy if exists requests_update_own_draft on public.delivery_requests;
drop policy if exists requests_delete_own_draft on public.delivery_requests;
create policy requests_select_own on public.delivery_requests for select to authenticated
  using (customer_id = (select auth.uid()));
create policy requests_insert_own_draft on public.delivery_requests for insert to authenticated
  with check (customer_id = (select auth.uid()) and state = 'draft');
create policy requests_update_own_draft on public.delivery_requests for update to authenticated
  using (customer_id = (select auth.uid()) and state = 'draft')
  with check (customer_id = (select auth.uid()) and state = 'draft');
create policy requests_delete_own_draft on public.delivery_requests for delete to authenticated
  using (customer_id = (select auth.uid()) and state = 'draft');

drop policy if exists trips_select_own on public.planned_trips;
drop policy if exists trips_insert_own on public.planned_trips;
drop policy if exists trips_update_own on public.planned_trips;
drop policy if exists trips_delete_own on public.planned_trips;
create policy trips_select_own on public.planned_trips for select to authenticated
  using (carrier_id = (select auth.uid()));
create policy trips_insert_own on public.planned_trips for insert to authenticated
  with check (
    carrier_id = (select auth.uid())
    and exists (
      select 1 from public.user_roles
      where user_id = (select auth.uid()) and role = 'carrier'
    )
  );
create policy trips_update_own on public.planned_trips for update to authenticated
  using (carrier_id = (select auth.uid()))
  with check (carrier_id = (select auth.uid()));
create policy trips_delete_own on public.planned_trips for delete to authenticated
  using (carrier_id = (select auth.uid()));

drop policy if exists offers_select_involved on public.offers;
drop policy if exists offers_insert_own on public.offers;
drop policy if exists offers_update_own_pending on public.offers;
create policy offers_select_involved on public.offers for select to authenticated
  using (
    carrier_id = (select auth.uid())
    or exists (
      select 1
      from public.delivery_requests request
      where request.id = offers.request_id
        and request.customer_id = (select auth.uid())
    )
  );
create policy offers_insert_own on public.offers for insert to authenticated
  with check (carrier_id = (select auth.uid()) and state = 'pending');
create policy offers_update_own_pending on public.offers for update to authenticated
  using (carrier_id = (select auth.uid()) and state = 'pending')
  with check (carrier_id = (select auth.uid()) and state in ('pending', 'withdrawn'));

