-- Customer business-run workspaces.
-- Suppliers and templates are private to their owner. Repeating a template
-- creates a normal ONYA draft so the existing declaration/publish flow remains
-- the single path into the marketplace.

-- Some historical/demo delivery events are loaded before their assignment.
-- A missing recipient means "no notification yet", not an invalid row.
create or replace function public.enqueue_notification(
  p_user_id uuid,
  p_notification_type text,
  p_title text,
  p_body text,
  p_request_id uuid default null,
  p_action_path text default null,
  p_dedupe_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  notification_id uuid;
begin
  if p_user_id is null then
    return null;
  end if;

  insert into public.notifications (
    user_id,
    notification_type,
    title,
    body,
    request_id,
    action_path,
    dedupe_key
  )
  values (
    p_user_id,
    p_notification_type,
    p_title,
    p_body,
    p_request_id,
    p_action_path,
    p_dedupe_key
  )
  on conflict (user_id, dedupe_key) do nothing
  returning id into notification_id;

  return notification_id;
end;
$$;

create table public.business_suppliers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 120),
  town text not null check (char_length(trim(town)) between 2 and 80),
  postcode text not null check (postcode ~ '^[0-9]{4}$'),
  address_line text not null check (char_length(trim(address_line)) between 5 and 200),
  contact_name text not null check (char_length(trim(contact_name)) between 2 and 120),
  contact_phone text not null check (char_length(trim(contact_phone)) between 8 and 30),
  category_label text not null default 'GENERAL',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, name)
);

create table public.business_run_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  supplier_id uuid not null references public.business_suppliers (id) on delete restrict,
  name text not null check (char_length(trim(name)) between 2 and 120),
  destination_town text not null check (char_length(trim(destination_town)) between 2 and 80),
  destination_postcode text not null check (destination_postcode ~ '^[0-9]{4}$'),
  destination_address_line text not null
    check (char_length(trim(destination_address_line)) between 5 and 200),
  destination_contact_name text not null
    check (char_length(trim(destination_contact_name)) between 2 and 120),
  destination_contact_phone text not null
    check (char_length(trim(destination_contact_phone)) between 8 and 30),
  item_name text not null check (char_length(trim(item_name)) between 2 and 160),
  item_description text,
  item_category public.item_category not null default 'general',
  quantity numeric(10, 2) not null check (quantity > 0),
  quantity_unit text not null default 'item',
  approximate_weight_kg numeric(10, 2) not null check (approximate_weight_kg > 0),
  declared_value_cents integer not null default 0 check (declared_value_cents >= 0),
  fragile boolean not null default false,
  temperature_controlled boolean not null default false,
  minimum_temperature_c numeric(5, 2),
  maximum_temperature_c numeric(5, 2),
  bounty_cents integer not null check (bounty_cents >= 2000),
  required_vehicle_type public.vehicle_type not null default 'small_van',
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_template_temperature_valid check (
    not temperature_controlled
    or (
      minimum_temperature_c is not null
      and maximum_temperature_c is not null
      and maximum_temperature_c >= minimum_temperature_c
    )
  ),
  unique (owner_id, name)
);

create table public.business_run_schedules (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  template_id uuid not null references public.business_run_templates (id) on delete cascade,
  weekdays smallint[] not null default '{}',
  local_pickup_time time not null,
  lead_time_hours integer not null default 24 check (lead_time_hours between 1 and 168),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    cardinality(weekdays) between 1 and 7
    and weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
  ),
  unique (owner_id, template_id)
);

create table public.business_run_instances (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  template_id uuid not null references public.business_run_templates (id) on delete restrict,
  request_id uuid not null references public.delivery_requests (id) on delete cascade,
  source text not null default 'manual_repeat'
    check (source in ('manual_repeat', 'schedule')),
  created_at timestamptz not null default now(),
  unique (request_id)
);

create index business_suppliers_owner_idx
  on public.business_suppliers (owner_id, name);
create index business_run_templates_owner_idx
  on public.business_run_templates (owner_id, active, created_at desc);
create index business_run_schedules_owner_idx
  on public.business_run_schedules (owner_id, active);
create index business_run_instances_owner_idx
  on public.business_run_instances (owner_id, created_at desc);

create trigger business_suppliers_set_updated_at
before update on public.business_suppliers
for each row execute function public.set_updated_at();

create trigger business_run_templates_set_updated_at
before update on public.business_run_templates
for each row execute function public.set_updated_at();

create trigger business_run_schedules_set_updated_at
before update on public.business_run_schedules
for each row execute function public.set_updated_at();

alter table public.business_suppliers enable row level security;
alter table public.business_run_templates enable row level security;
alter table public.business_run_schedules enable row level security;
alter table public.business_run_instances enable row level security;

grant select, insert, update, delete on public.business_suppliers to authenticated;
grant select, insert, update, delete on public.business_run_templates to authenticated;
grant select, insert, update, delete on public.business_run_schedules to authenticated;
grant select on public.business_run_instances to authenticated;

create policy business_suppliers_owner_all
  on public.business_suppliers for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy business_run_templates_owner_all
  on public.business_run_templates for all to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1
      from public.business_suppliers supplier
      where supplier.id = supplier_id
        and supplier.owner_id = (select auth.uid())
    )
  )
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1
      from public.business_suppliers supplier
      where supplier.id = supplier_id
        and supplier.owner_id = (select auth.uid())
    )
  );

create policy business_run_schedules_owner_all
  on public.business_run_schedules for all to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1
      from public.business_run_templates template
      where template.id = template_id
        and template.owner_id = (select auth.uid())
    )
  )
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1
      from public.business_run_templates template
      where template.id = template_id
        and template.owner_id = (select auth.uid())
    )
  );

create policy business_run_instances_owner_select
  on public.business_run_instances for select to authenticated
  using (owner_id = (select auth.uid()));

create policy business_suppliers_admin_select
  on public.business_suppliers for select to authenticated
  using ((select public.is_current_user_admin()));

create policy business_run_templates_admin_select
  on public.business_run_templates for select to authenticated
  using ((select public.is_current_user_admin()));

create policy business_run_schedules_admin_select
  on public.business_run_schedules for select to authenticated
  using ((select public.is_current_user_admin()));

create policy business_run_instances_admin_select
  on public.business_run_instances for select to authenticated
  using ((select public.is_current_user_admin()));

create or replace function public.repeat_business_run(p_template_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  run_template public.business_run_templates;
  supplier public.business_suppliers;
  new_request_id uuid;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  select *
  into run_template
  from public.business_run_templates
  where id = p_template_id
    and owner_id = current_user_id
    and active;

  if run_template.id is null then
    raise exception 'Active business run template was not found';
  end if;

  select *
  into supplier
  from public.business_suppliers
  where id = run_template.supplier_id
    and owner_id = current_user_id;

  if supplier.id is null then
    raise exception 'Business run supplier was not found';
  end if;

  insert into public.delivery_requests (
    customer_id,
    state,
    pickup_town,
    pickup_postcode,
    destination_town,
    destination_postcode,
    pickup_address,
    destination_address,
    pickup_contact,
    destination_contact,
    proposed_bounty_cents,
    allow_offers,
    required_vehicle_type,
    notes
  ) values (
    current_user_id,
    'draft',
    supplier.town,
    supplier.postcode,
    run_template.destination_town,
    run_template.destination_postcode,
    jsonb_build_object('address_line', supplier.address_line),
    jsonb_build_object('address_line', run_template.destination_address_line),
    jsonb_build_object('name', supplier.contact_name, 'phone', supplier.contact_phone),
    jsonb_build_object(
      'name', run_template.destination_contact_name,
      'phone', run_template.destination_contact_phone
    ),
    run_template.bounty_cents,
    true,
    run_template.required_vehicle_type,
    run_template.notes
  )
  returning id into new_request_id;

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
    new_request_id,
    run_template.item_name,
    run_template.item_description,
    run_template.item_category,
    run_template.quantity,
    run_template.quantity_unit,
    run_template.approximate_weight_kg,
    run_template.declared_value_cents,
    run_template.fragile,
    run_template.temperature_controlled,
    run_template.minimum_temperature_c,
    run_template.maximum_temperature_c
  );

  insert into public.business_run_instances (
    owner_id,
    template_id,
    request_id
  ) values (
    current_user_id,
    run_template.id,
    new_request_id
  );

  return new_request_id;
end;
$$;

revoke all on function public.repeat_business_run(uuid) from public;
grant execute on function public.repeat_business_run(uuid) to authenticated;
