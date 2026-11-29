create table public.marketplace_category_rules (
  category public.item_category primary key,
  display_name text not null,
  enabled boolean not null default true,
  business_only boolean not null default false,
  recipient_age_check_required boolean not null default false,
  compliance_note text not null default '',
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.marketplace_category_audit (
  id uuid primary key default gen_random_uuid(),
  category public.item_category not null,
  enabled_before boolean not null,
  enabled_after boolean not null,
  compliance_note text not null,
  actor_id uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

insert into public.marketplace_category_rules (
  category,
  display_name,
  enabled,
  business_only,
  recipient_age_check_required,
  compliance_note
) values
  ('general', 'General goods', true, false, false, 'Standard marketplace category'),
  ('groceries', 'Groceries', true, false, false, 'Standard food delivery controls'),
  ('meat', 'Meat', true, false, false, 'Temperature declaration supported'),
  ('seafood', 'Seafood', true, false, false, 'Temperature declaration supported'),
  (
    'alcohol_business',
    'Alcohol — licensed business only',
    false,
    true,
    true,
    'Launch gate is closed until licensing and age-check operations are approved'
  ),
  ('other', 'Other declared goods', true, false, false, 'Manual contents declaration required')
on conflict do nothing;

alter table public.marketplace_category_rules enable row level security;
alter table public.marketplace_category_audit enable row level security;

revoke all on public.marketplace_category_rules, public.marketplace_category_audit
  from anon;
revoke insert, update, delete
  on public.marketplace_category_rules, public.marketplace_category_audit
  from authenticated;
grant select on public.marketplace_category_rules, public.marketplace_category_audit
  to authenticated;

create policy category_rules_authenticated_select
  on public.marketplace_category_rules for select
  to authenticated
  using (true);

create policy category_audit_admin_select
  on public.marketplace_category_audit for select
  to authenticated
  using ((select public.is_current_user_admin()));

create or replace function public.update_marketplace_category_rule(
  p_category public.item_category,
  p_enabled boolean,
  p_compliance_note text
)
returns public.marketplace_category_rules
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  existing public.marketplace_category_rules;
  updated_rule public.marketplace_category_rules;
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator access required';
  end if;

  select *
  into existing
  from public.marketplace_category_rules
  where category = p_category
  for update;

  if existing.category is null then
    raise exception 'Marketplace category was not found';
  end if;

  if p_category <> 'alcohol_business' then
    raise exception 'Core marketplace categories cannot be disabled here';
  end if;

  if char_length(trim(p_compliance_note)) < 12 then
    raise exception 'Record a clear compliance reason for this change';
  end if;

  update public.marketplace_category_rules
  set enabled = p_enabled,
      compliance_note = trim(p_compliance_note),
      updated_by = current_user_id,
      updated_at = now()
  where category = p_category
  returning * into updated_rule;

  insert into public.marketplace_category_audit (
    category,
    enabled_before,
    enabled_after,
    compliance_note,
    actor_id
  ) values (
    p_category,
    existing.enabled,
    p_enabled,
    trim(p_compliance_note),
    current_user_id
  );

  return updated_rule;
end;
$$;

create or replace function public.enforce_marketplace_category_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  blocked_name text;
  business_required_name text;
begin
  if new.state <> 'open' or old.state = 'open' then
    return new;
  end if;

  select rule.display_name
  into blocked_name
  from public.delivery_items item
  join public.marketplace_category_rules rule
    on rule.category = item.category
  where item.request_id = new.id
    and not rule.enabled
  limit 1;

  if blocked_name is not null then
    raise exception '% is not available in the marketplace yet', blocked_name;
  end if;

  select rule.display_name
  into business_required_name
  from public.delivery_items item
  join public.marketplace_category_rules rule
    on rule.category = item.category
  where item.request_id = new.id
    and rule.business_only
    and not exists (
      select 1
      from public.business_profiles business
      where business.owner_id = new.customer_id
    )
  limit 1;

  if business_required_name is not null then
    raise exception '% requires a verified business workspace',
      business_required_name;
  end if;

  return new;
end;
$$;

create trigger delivery_requests_enforce_category_rules
before update of state on public.delivery_requests
for each row execute function public.enforce_marketplace_category_rules();

revoke all on function public.update_marketplace_category_rule(
  public.item_category, boolean, text
) from public;
grant execute on function public.update_marketplace_category_rule(
  public.item_category, boolean, text
) to authenticated;
