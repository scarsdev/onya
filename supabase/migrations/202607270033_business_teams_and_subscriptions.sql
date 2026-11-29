create table public.business_memberships (
  business_owner_id uuid not null
    references public.business_profiles (owner_id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'dispatcher', 'viewer')),
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (business_owner_id, user_id)
);

create table public.business_subscriptions (
  business_owner_id uuid primary key
    references public.business_profiles (owner_id) on delete cascade,
  plan_code text not null default 'business_plus'
    check (plan_code in ('business_plus')),
  status text not null default 'inactive'
    check (
      status in (
        'inactive',
        'checkout_pending',
        'trialing',
        'active',
        'past_due',
        'paused',
        'cancelled',
        'unpaid'
      )
    ),
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  stripe_checkout_session_id text unique,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger business_subscriptions_set_updated_at
before update on public.business_subscriptions
for each row execute function public.set_updated_at();

insert into public.business_memberships (
  business_owner_id,
  user_id,
  role,
  added_by
)
select owner_id, owner_id, 'owner', owner_id
from public.business_profiles
on conflict do nothing;

create or replace function public.is_business_member(
  p_business_owner_id uuid,
  p_allowed_roles text[] default array[
    'owner',
    'manager',
    'dispatcher',
    'viewer'
  ]::text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_memberships membership
    where membership.business_owner_id = p_business_owner_id
      and membership.user_id = (select auth.uid())
      and membership.role = any(p_allowed_roles)
  );
$$;

revoke all on function public.is_business_member(uuid, text[]) from public;
grant execute on function public.is_business_member(uuid, text[])
  to authenticated;

alter table public.business_memberships enable row level security;
alter table public.business_subscriptions enable row level security;

revoke all on public.business_memberships, public.business_subscriptions
  from anon;
revoke insert, update, delete
  on public.business_memberships, public.business_subscriptions
  from authenticated;
grant select on public.business_memberships, public.business_subscriptions
  to authenticated;

create policy business_memberships_team_select
  on public.business_memberships for select
  to authenticated
  using (public.is_business_member(business_owner_id));

create policy business_subscriptions_team_select
  on public.business_subscriptions for select
  to authenticated
  using (public.is_business_member(business_owner_id));

drop policy business_profiles_select_own on public.business_profiles;
create policy business_profiles_team_select
  on public.business_profiles for select
  to authenticated
  using (public.is_business_member(owner_id));

drop policy business_suppliers_owner_all on public.business_suppliers;
create policy business_suppliers_team_all
  on public.business_suppliers for all
  to authenticated
  using (
    public.is_business_member(
      owner_id,
      array['owner', 'manager', 'dispatcher', 'viewer']::text[]
    )
  )
  with check (
    public.is_business_member(
      owner_id,
      array['owner', 'manager', 'dispatcher']::text[]
    )
  );

drop policy business_run_templates_owner_all on public.business_run_templates;
create policy business_run_templates_team_all
  on public.business_run_templates for all
  to authenticated
  using (
    public.is_business_member(
      owner_id,
      array['owner', 'manager', 'dispatcher', 'viewer']::text[]
    )
  )
  with check (
    public.is_business_member(
      owner_id,
      array['owner', 'manager', 'dispatcher']::text[]
    )
    and exists (
      select 1
      from public.business_suppliers supplier
      where supplier.id = supplier_id
        and supplier.owner_id = owner_id
    )
  );

drop policy business_run_schedules_owner_all on public.business_run_schedules;
create policy business_run_schedules_team_all
  on public.business_run_schedules for all
  to authenticated
  using (
    public.is_business_member(
      owner_id,
      array['owner', 'manager', 'dispatcher', 'viewer']::text[]
    )
  )
  with check (
    public.is_business_member(
      owner_id,
      array['owner', 'manager', 'dispatcher']::text[]
    )
    and exists (
      select 1
      from public.business_run_templates template
      where template.id = template_id
        and template.owner_id = owner_id
    )
  );

drop policy business_run_instances_owner_select
  on public.business_run_instances;
create policy business_run_instances_team_select
  on public.business_run_instances for select
  to authenticated
  using (public.is_business_member(owner_id));

create or replace function public.get_my_business_workspace()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with selected_business as (
    select
      business.owner_id,
      business.trading_name,
      business.abn,
      membership.role
    from public.business_memberships membership
    join public.business_profiles business
      on business.owner_id = membership.business_owner_id
    where membership.user_id = (select auth.uid())
    order by
      case membership.role when 'owner' then 0 else 1 end,
      membership.created_at
    limit 1
  )
  select jsonb_build_object(
    'business', jsonb_build_object(
      'owner_id', selected.owner_id,
      'trading_name', selected.trading_name,
      'abn', selected.abn,
      'my_role', selected.role
    ),
    'members', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'user_id', membership.user_id,
          'full_name', profile.full_name,
          'email', auth_user.email,
          'role', membership.role,
          'created_at', membership.created_at
        )
        order by
          case membership.role
            when 'owner' then 0
            when 'manager' then 1
            when 'dispatcher' then 2
            else 3
          end,
          profile.full_name
      )
      from public.business_memberships membership
      join public.profiles profile on profile.id = membership.user_id
      join auth.users auth_user on auth_user.id = membership.user_id
      where membership.business_owner_id = selected.owner_id
    ), '[]'::jsonb),
    'subscription', coalesce((
      select to_jsonb(subscription)
        - 'stripe_customer_id'
        - 'stripe_subscription_id'
        - 'stripe_checkout_session_id'
      from public.business_subscriptions subscription
      where subscription.business_owner_id = selected.owner_id
    ), jsonb_build_object(
      'plan_code', 'business_plus',
      'status', 'inactive',
      'current_period_end', null,
      'cancel_at_period_end', false
    ))
  )
  from selected_business selected;
$$;

create or replace function public.add_business_team_member(
  p_email text,
  p_role text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  selected_membership public.business_memberships;
  invited_user auth.users;
begin
  select *
  into selected_membership
  from public.business_memberships membership
  where membership.user_id = current_user_id
    and membership.role in ('owner', 'manager')
  order by case membership.role when 'owner' then 0 else 1 end
  limit 1;

  if selected_membership.business_owner_id is null then
    raise exception 'Only a business owner or manager can add team members';
  end if;

  if p_role not in ('manager', 'dispatcher', 'viewer') then
    raise exception 'Choose manager, dispatcher or viewer access';
  end if;

  if selected_membership.role = 'manager' and p_role = 'manager' then
    raise exception 'Only the business owner can add another manager';
  end if;

  select *
  into invited_user
  from auth.users
  where lower(email) = lower(trim(p_email))
    and email_confirmed_at is not null;

  if invited_user.id is null then
    raise exception 'That person must create and verify their ONYA account first';
  end if;

  if invited_user.id = selected_membership.business_owner_id then
    raise exception 'The business owner is already on this team';
  end if;

  insert into public.business_memberships (
    business_owner_id,
    user_id,
    role,
    added_by
  ) values (
    selected_membership.business_owner_id,
    invited_user.id,
    p_role,
    current_user_id
  )
  on conflict (business_owner_id, user_id) do update
  set role = excluded.role,
      added_by = excluded.added_by;

  return public.get_my_business_workspace();
end;
$$;

create or replace function public.remove_business_team_member(
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  selected_membership public.business_memberships;
  target_role text;
begin
  select *
  into selected_membership
  from public.business_memberships membership
  where membership.user_id = current_user_id
    and membership.role in ('owner', 'manager')
  order by case membership.role when 'owner' then 0 else 1 end
  limit 1;

  if selected_membership.business_owner_id is null then
    raise exception 'Only a business owner or manager can remove team members';
  end if;

  select role
  into target_role
  from public.business_memberships
  where business_owner_id = selected_membership.business_owner_id
    and user_id = p_user_id;

  if target_role is null then
    raise exception 'Team member was not found';
  end if;

  if target_role = 'owner' then
    raise exception 'The business owner cannot be removed';
  end if;

  if selected_membership.role = 'manager' and target_role = 'manager' then
    raise exception 'Only the business owner can remove a manager';
  end if;

  delete from public.business_memberships
  where business_owner_id = selected_membership.business_owner_id
    and user_id = p_user_id;

  return public.get_my_business_workspace();
end;
$$;

create or replace function public.prepare_business_subscription_checkout()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  business public.business_profiles;
  auth_user auth.users;
  subscription public.business_subscriptions;
begin
  select profile.*
  into business
  from public.business_profiles profile
  where profile.owner_id = current_user_id;

  if business.owner_id is null then
    raise exception 'Only the business owner can manage the subscription';
  end if;

  select *
  into auth_user
  from auth.users
  where id = current_user_id;

  select *
  into subscription
  from public.business_subscriptions existing
  where existing.business_owner_id = current_user_id;

  return jsonb_build_object(
    'business_owner_id', current_user_id,
    'business_name', business.trading_name,
    'email', auth_user.email,
    'stripe_customer_id', subscription.stripe_customer_id,
    'status', coalesce(subscription.status, 'inactive')
  );
end;
$$;

create or replace function public.record_business_subscription_checkout(
  p_business_owner_id uuid,
  p_checkout_session_id text,
  p_stripe_customer_id text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.role()) <> 'service_role' then
    raise exception 'Service role required';
  end if;

  insert into public.business_subscriptions (
    business_owner_id,
    status,
    stripe_customer_id,
    stripe_checkout_session_id
  ) values (
    p_business_owner_id,
    'checkout_pending',
    p_stripe_customer_id,
    p_checkout_session_id
  )
  on conflict (business_owner_id) do update
  set status = case
        when public.business_subscriptions.status in ('active', 'trialing')
          then public.business_subscriptions.status
        else 'checkout_pending'
      end,
      stripe_customer_id = coalesce(
        excluded.stripe_customer_id,
        public.business_subscriptions.stripe_customer_id
      ),
      stripe_checkout_session_id = excluded.stripe_checkout_session_id;
end;
$$;

create or replace function public.sync_business_subscription(
  p_business_owner_id uuid,
  p_status text,
  p_stripe_customer_id text,
  p_stripe_subscription_id text,
  p_current_period_end timestamptz default null,
  p_cancel_at_period_end boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  normalised_status text;
begin
  if (select auth.role()) <> 'service_role' then
    raise exception 'Service role required';
  end if;

  normalised_status := case p_status
    when 'canceled' then 'cancelled'
    when 'incomplete_expired' then 'cancelled'
    when 'incomplete' then 'checkout_pending'
    when 'active' then 'active'
    when 'trialing' then 'trialing'
    when 'past_due' then 'past_due'
    when 'paused' then 'paused'
    when 'unpaid' then 'unpaid'
    else 'inactive'
  end;

  insert into public.business_subscriptions (
    business_owner_id,
    status,
    stripe_customer_id,
    stripe_subscription_id,
    current_period_end,
    cancel_at_period_end
  ) values (
    p_business_owner_id,
    normalised_status,
    p_stripe_customer_id,
    p_stripe_subscription_id,
    p_current_period_end,
    p_cancel_at_period_end
  )
  on conflict (business_owner_id) do update
  set status = excluded.status,
      stripe_customer_id = excluded.stripe_customer_id,
      stripe_subscription_id = excluded.stripe_subscription_id,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end;
end;
$$;

revoke all on function public.get_my_business_workspace() from public;
revoke all on function public.add_business_team_member(text, text) from public;
revoke all on function public.remove_business_team_member(uuid) from public;
revoke all on function public.prepare_business_subscription_checkout()
  from public;
revoke all on function public.record_business_subscription_checkout(
  uuid, text, text
) from public;
revoke all on function public.sync_business_subscription(
  uuid, text, text, text, timestamptz, boolean
) from public;

grant execute on function public.get_my_business_workspace()
  to authenticated;
grant execute on function public.add_business_team_member(text, text)
  to authenticated;
grant execute on function public.remove_business_team_member(uuid)
  to authenticated;
grant execute on function public.prepare_business_subscription_checkout()
  to authenticated;
grant execute on function public.record_business_subscription_checkout(
  uuid, text, text
) to service_role;
grant execute on function public.sync_business_subscription(
  uuid, text, text, text, timestamptz, boolean
) to service_role;

create or replace function public.complete_account_onboarding_business_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.business_memberships (
    business_owner_id,
    user_id,
    role,
    added_by
  ) values (
    new.owner_id,
    new.owner_id,
    'owner',
    new.owner_id
  )
  on conflict do nothing;
  return new;
end;
$$;

create trigger business_profile_seed_owner_membership
after insert on public.business_profiles
for each row execute function public.complete_account_onboarding_business_owner();
