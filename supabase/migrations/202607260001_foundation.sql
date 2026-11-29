create extension if not exists pgcrypto;

create type public.user_role as enum ('customer', 'carrier', 'administrator');
create type public.delivery_state as enum (
  'draft',
  'open',
  'offer_selected',
  'payment_required',
  'accepted',
  'ready_for_pickup',
  'collected',
  'in_transit',
  'arriving',
  'delivered_pending_confirmation',
  'completed',
  'cancelled',
  'disputed'
);
create type public.item_category as enum (
  'general',
  'groceries',
  'meat',
  'seafood',
  'alcohol_business',
  'other'
);
create type public.vehicle_type as enum (
  'car',
  'ute',
  'small_van',
  'large_van',
  'refrigerated_van',
  'truck'
);
create type public.offer_state as enum ('pending', 'accepted', 'withdrawn', 'declined', 'expired');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 120),
  home_town text not null check (char_length(home_town) between 2 and 100),
  postcode text not null check (postcode ~ '^[0-9]{4}$'),
  phone text,
  profile_photo_path text,
  terms_accepted_at timestamptz not null,
  privacy_accepted_at timestamptz not null,
  prohibited_items_accepted_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.user_role not null,
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table public.delivery_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id),
  state public.delivery_state not null default 'draft',
  pickup_town text not null,
  pickup_postcode text not null check (pickup_postcode ~ '^[0-9]{4}$'),
  destination_town text not null,
  destination_postcode text not null check (destination_postcode ~ '^[0-9]{4}$'),
  pickup_address jsonb,
  destination_address jsonb,
  pickup_contact jsonb,
  destination_contact jsonb,
  earliest_pickup_at timestamptz,
  delivery_deadline_at timestamptz,
  proposed_bounty_cents integer check (proposed_bounty_cents >= 0),
  allow_offers boolean not null default true,
  required_vehicle_type public.vehicle_type,
  purchase_order_reference text,
  collection_reference text,
  notes text,
  declaration_accepted_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint request_timing_valid check (
    delivery_deadline_at is null
    or earliest_pickup_at is null
    or delivery_deadline_at > earliest_pickup_at
  ),
  constraint open_request_has_declaration check (
    state = 'draft' or declaration_accepted_at is not null
  )
);

create index delivery_requests_customer_created_idx
  on public.delivery_requests (customer_id, created_at desc);
create index delivery_requests_marketplace_idx
  on public.delivery_requests (state, pickup_postcode, destination_postcode, earliest_pickup_at)
  where state = 'open';

create table public.delivery_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.delivery_requests (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 160),
  description text,
  category public.item_category not null default 'general',
  quantity numeric(10, 2) not null default 1 check (quantity > 0),
  quantity_unit text not null default 'item',
  approximate_weight_kg numeric(10, 2) check (approximate_weight_kg > 0),
  length_cm numeric(10, 2) check (length_cm > 0),
  width_cm numeric(10, 2) check (width_cm > 0),
  height_cm numeric(10, 2) check (height_cm > 0),
  declared_value_cents integer check (declared_value_cents >= 0),
  fragile boolean not null default false,
  temperature_controlled boolean not null default false,
  minimum_temperature_c numeric(5, 2),
  maximum_temperature_c numeric(5, 2),
  photo_paths text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint temperature_range_valid check (
    not temperature_controlled
    or (
      minimum_temperature_c is not null
      and maximum_temperature_c is not null
      and maximum_temperature_c >= minimum_temperature_c
    )
  )
);

create index delivery_items_request_idx on public.delivery_items (request_id);

create table public.planned_trips (
  id uuid primary key default gen_random_uuid(),
  carrier_id uuid not null references public.profiles (id),
  origin_town text not null,
  origin_postcode text not null check (origin_postcode ~ '^[0-9]{4}$'),
  destination_town text not null,
  destination_postcode text not null check (destination_postcode ~ '^[0-9]{4}$'),
  departure_window_start timestamptz not null,
  departure_window_end timestamptz not null,
  expected_arrival_at timestamptz,
  vehicle_type public.vehicle_type not null,
  available_weight_kg numeric(10, 2) check (available_weight_kg > 0),
  cargo_space text,
  refrigerated boolean not null default false,
  insulated boolean not null default false,
  maximum_detour_km numeric(8, 2) not null default 10 check (maximum_detour_km >= 0),
  accepted_categories public.item_category[] not null default array['general']::public.item_category[],
  repeats_weekly boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint departure_window_valid check (departure_window_end >= departure_window_start)
);

create index planned_trips_carrier_departure_idx
  on public.planned_trips (carrier_id, departure_window_start);
create index planned_trips_route_departure_idx
  on public.planned_trips (origin_postcode, destination_postcode, departure_window_start);

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.delivery_requests (id) on delete cascade,
  carrier_id uuid not null references public.profiles (id),
  planned_trip_id uuid references public.planned_trips (id),
  amount_cents integer not null check (amount_cents > 0),
  message text,
  estimated_pickup_at timestamptz,
  estimated_delivery_at timestamptz,
  state public.offer_state not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (request_id, carrier_id)
);

create index offers_request_state_idx on public.offers (request_id, state, created_at);
create index offers_carrier_state_idx on public.offers (carrier_id, state, created_at);

create table public.delivery_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.delivery_requests (id) on delete cascade,
  actor_id uuid references public.profiles (id),
  event_type text not null,
  from_state public.delivery_state,
  to_state public.delivery_state,
  metadata jsonb not null default '{}',
  idempotency_key uuid,
  created_at timestamptz not null default now(),
  unique (request_id, idempotency_key)
);

create index delivery_events_request_created_idx
  on public.delivery_events (request_id, created_at);

create table public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  configuration jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();
create trigger requests_set_updated_at
before update on public.delivery_requests
for each row execute function public.set_updated_at();
create trigger items_set_updated_at
before update on public.delivery_items
for each row execute function public.set_updated_at();
create trigger trips_set_updated_at
before update on public.planned_trips
for each row execute function public.set_updated_at();
create trigger offers_set_updated_at
before update on public.offers
for each row execute function public.set_updated_at();

create or replace function public.is_valid_delivery_transition(
  current_state public.delivery_state,
  next_state public.delivery_state
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case current_state
    when 'draft' then next_state in ('open', 'cancelled')
    when 'open' then next_state in ('offer_selected', 'cancelled')
    when 'offer_selected' then next_state in ('payment_required', 'open', 'cancelled')
    when 'payment_required' then next_state in ('accepted', 'open', 'cancelled')
    when 'accepted' then next_state in ('ready_for_pickup', 'cancelled', 'disputed')
    when 'ready_for_pickup' then next_state in ('collected', 'cancelled', 'disputed')
    when 'collected' then next_state in ('in_transit', 'disputed')
    when 'in_transit' then next_state in ('arriving', 'delivered_pending_confirmation', 'disputed')
    when 'arriving' then next_state in ('in_transit', 'delivered_pending_confirmation', 'disputed')
    when 'delivered_pending_confirmation' then next_state in ('completed', 'disputed')
    when 'disputed' then next_state in ('completed', 'cancelled')
    else false
  end;
$$;

create or replace function public.transition_owned_request(
  p_request_id uuid,
  p_next_state public.delivery_state,
  p_event_metadata jsonb default '{}',
  p_event_idempotency_key uuid default gen_random_uuid()
)
returns public.delivery_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_request public.delivery_requests;
  previous_state public.delivery_state;
begin
  select *
   into current_request
    from public.delivery_requests
   where id = p_request_id
   for update;

  if current_request.id is null then
    raise exception 'Request not found';
  end if;

  if current_request.customer_id <> auth.uid() then
    raise exception 'Not authorised';
  end if;

  if not public.is_valid_delivery_transition(current_request.state, p_next_state) then
    raise exception 'Invalid delivery transition: % -> %', current_request.state, p_next_state;
  end if;

  previous_state := current_request.state;

  update public.delivery_requests
     set state = p_next_state,
         published_at = case
           when p_next_state = 'open' and published_at is null then now()
           else published_at
         end
   where id = p_request_id
   returning * into current_request;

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
    auth.uid(),
    'state_transition',
    previous_state,
    p_next_state,
    p_event_metadata,
    p_event_idempotency_key
  )
  on conflict (request_id, idempotency_key) do nothing;

  return current_request;
end;
$$;

revoke all on function public.transition_owned_request(uuid, public.delivery_state, jsonb, uuid)
  from public;
grant execute on function public.transition_owned_request(uuid, public.delivery_state, jsonb, uuid)
  to authenticated;

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.delivery_requests enable row level security;
alter table public.delivery_items enable row level security;
alter table public.planned_trips enable row level security;
alter table public.offers enable row level security;
alter table public.delivery_events enable row level security;
alter table public.feature_flags enable row level security;

create policy profiles_select_own
  on public.profiles for select
  to authenticated
  using (id = auth.uid());
create policy profiles_insert_own
  on public.profiles for insert
  to authenticated
  with check (id = auth.uid());
create policy profiles_update_own
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy roles_select_own
  on public.user_roles for select
  to authenticated
  using (user_id = auth.uid());
create policy roles_insert_own_non_admin
  on public.user_roles for insert
  to authenticated
  with check (user_id = auth.uid() and role <> 'administrator');
create policy roles_delete_own_non_admin
  on public.user_roles for delete
  to authenticated
  using (user_id = auth.uid() and role <> 'administrator');

create policy requests_select_own
  on public.delivery_requests for select
  to authenticated
  using (customer_id = auth.uid());
create policy requests_insert_own_draft
  on public.delivery_requests for insert
  to authenticated
  with check (customer_id = auth.uid() and state = 'draft');
create policy requests_update_own_draft
  on public.delivery_requests for update
  to authenticated
  using (customer_id = auth.uid() and state = 'draft')
  with check (customer_id = auth.uid() and state = 'draft');
create policy requests_delete_own_draft
  on public.delivery_requests for delete
  to authenticated
  using (customer_id = auth.uid() and state = 'draft');

create policy items_select_for_owned_request
  on public.delivery_items for select
  to authenticated
  using (
    exists (
      select 1
      from public.delivery_requests request
      where request.id = delivery_items.request_id
        and request.customer_id = auth.uid()
    )
  );
create policy items_insert_for_owned_draft
  on public.delivery_items for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.delivery_requests request
      where request.id = delivery_items.request_id
        and request.customer_id = auth.uid()
        and request.state = 'draft'
    )
  );
create policy items_update_for_owned_draft
  on public.delivery_items for update
  to authenticated
  using (
    exists (
      select 1
      from public.delivery_requests request
      where request.id = delivery_items.request_id
        and request.customer_id = auth.uid()
        and request.state = 'draft'
    )
  )
  with check (
    exists (
      select 1
      from public.delivery_requests request
      where request.id = delivery_items.request_id
        and request.customer_id = auth.uid()
        and request.state = 'draft'
    )
  );
create policy items_delete_for_owned_draft
  on public.delivery_items for delete
  to authenticated
  using (
    exists (
      select 1
      from public.delivery_requests request
      where request.id = delivery_items.request_id
        and request.customer_id = auth.uid()
        and request.state = 'draft'
    )
  );

create policy trips_select_own
  on public.planned_trips for select
  to authenticated
  using (carrier_id = auth.uid());
create policy trips_insert_own
  on public.planned_trips for insert
  to authenticated
  with check (
    carrier_id = auth.uid()
    and exists (
      select 1 from public.user_roles
      where user_id = auth.uid() and role = 'carrier'
    )
  );
create policy trips_update_own
  on public.planned_trips for update
  to authenticated
  using (carrier_id = auth.uid())
  with check (carrier_id = auth.uid());
create policy trips_delete_own
  on public.planned_trips for delete
  to authenticated
  using (carrier_id = auth.uid());

create policy offers_select_involved
  on public.offers for select
  to authenticated
  using (
    carrier_id = auth.uid()
    or exists (
      select 1
      from public.delivery_requests request
      where request.id = offers.request_id
        and request.customer_id = auth.uid()
    )
  );
create policy offers_insert_own
  on public.offers for insert
  to authenticated
  with check (carrier_id = auth.uid() and state = 'pending');
create policy offers_update_own_pending
  on public.offers for update
  to authenticated
  using (carrier_id = auth.uid() and state = 'pending')
  with check (carrier_id = auth.uid() and state in ('pending', 'withdrawn'));

create policy events_select_for_owned_request
  on public.delivery_events for select
  to authenticated
  using (
    exists (
      select 1
      from public.delivery_requests request
      where request.id = delivery_events.request_id
        and request.customer_id = auth.uid()
    )
  );
