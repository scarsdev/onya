alter table public.profiles
  add column if not exists onboarding_completed_at timestamptz;

create table public.carrier_profiles (
  carrier_id uuid primary key references public.profiles (id) on delete cascade,
  licence_state text not null check (licence_state ~ '^[A-Z]{2,3}$'),
  licence_expiry date not null,
  primary_vehicle_type public.vehicle_type not null,
  vehicle_description text not null check (
    char_length(trim(vehicle_description)) between 2 and 120
  ),
  registration_number text not null check (
    char_length(trim(registration_number)) between 2 and 12
  ),
  refrigerated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.business_profiles (
  owner_id uuid primary key references public.profiles (id) on delete cascade,
  trading_name text not null check (
    char_length(trim(trading_name)) between 2 and 160
  ),
  abn text not null check (abn ~ '^[0-9]{11}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger carrier_profiles_set_updated_at
before update on public.carrier_profiles
for each row execute function public.set_updated_at();

create trigger business_profiles_set_updated_at
before update on public.business_profiles
for each row execute function public.set_updated_at();

alter table public.carrier_profiles enable row level security;
alter table public.business_profiles enable row level security;

revoke all on public.carrier_profiles, public.business_profiles from anon;
revoke insert, update, delete on public.carrier_profiles, public.business_profiles
  from authenticated;
grant select on public.carrier_profiles, public.business_profiles to authenticated;

create policy carrier_profiles_select_own
  on public.carrier_profiles for select
  to authenticated
  using (carrier_id = (select auth.uid()));

create policy business_profiles_select_own
  on public.business_profiles for select
  to authenticated
  using (owner_id = (select auth.uid()));

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
) values (
  'profile-photos',
  'profile-photos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy profile_photos_insert_own
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy profile_photos_select_own
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy profile_photos_update_own
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy profile_photos_delete_own
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create or replace function public.get_my_onboarding_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'completed', profile.onboarding_completed_at is not null,
    'phone', auth_user.phone,
    'phone_verified', auth_user.phone_confirmed_at is not null,
    'profile', jsonb_build_object(
      'full_name', profile.full_name,
      'home_town', profile.home_town,
      'postcode', profile.postcode,
      'profile_photo_path', profile.profile_photo_path
    ),
    'roles', coalesce((
      select jsonb_agg(role.role order by role.role)
      from public.user_roles role
      where role.user_id = profile.id
    ), '[]'::jsonb)
  )
  from public.profiles profile
  join auth.users auth_user on auth_user.id = profile.id
  where profile.id = (select auth.uid());
$$;

create or replace function public.complete_account_onboarding(
  p_account_kind text,
  p_full_name text,
  p_home_town text,
  p_postcode text,
  p_profile_photo_path text,
  p_policies_accepted boolean,
  p_licence_state text default null,
  p_licence_expiry date default null,
  p_vehicle_type public.vehicle_type default null,
  p_vehicle_description text default null,
  p_registration_number text default null,
  p_refrigerated boolean default false,
  p_business_name text default null,
  p_abn text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  auth_user auth.users;
  accepted_at timestamptz := now();
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  select *
  into auth_user
  from auth.users
  where id = current_user_id
  for update;

  if auth_user.phone_confirmed_at is null then
    raise exception 'Verify your mobile number before finishing setup';
  end if;

  if p_account_kind not in ('customer', 'carrier', 'business') then
    raise exception 'Choose customer, carrier or business';
  end if;

  if char_length(trim(p_full_name)) not between 2 and 120 then
    raise exception 'Enter your full name';
  end if;

  if char_length(trim(p_home_town)) not between 2 and 100 then
    raise exception 'Enter your home town';
  end if;

  if trim(p_postcode) !~ '^[0-9]{4}$' then
    raise exception 'Enter a four-digit postcode';
  end if;

  if not p_policies_accepted then
    raise exception 'Accept the ONYA policies before continuing';
  end if;

  if p_profile_photo_path is null
    or p_profile_photo_path !~ ('^' || current_user_id::text || '/')
  then
    raise exception 'Add a profile photo before continuing';
  end if;

  if p_account_kind = 'carrier' then
    if coalesce(upper(trim(p_licence_state)), '') !~ '^[A-Z]{2,3}$'
      or p_licence_expiry is null
      or p_licence_expiry <= current_date
      or p_vehicle_type is null
      or char_length(trim(coalesce(p_vehicle_description, ''))) not between 2 and 120
      or char_length(trim(coalesce(p_registration_number, ''))) not between 2 and 12
    then
      raise exception 'Complete your current licence and vehicle details';
    end if;
  end if;

  if p_account_kind = 'business' then
    if char_length(trim(coalesce(p_business_name, ''))) not between 2 and 160
      or regexp_replace(coalesce(p_abn, ''), '[^0-9]', '', 'g') !~ '^[0-9]{11}$'
    then
      raise exception 'Enter your trading name and 11-digit ABN';
    end if;
  end if;

  update public.profiles
  set full_name = trim(p_full_name),
      home_town = trim(p_home_town),
      postcode = trim(p_postcode),
      phone = auth_user.phone,
      profile_photo_path = p_profile_photo_path,
      terms_accepted_at = accepted_at,
      privacy_accepted_at = accepted_at,
      prohibited_items_accepted_at = accepted_at,
      onboarding_completed_at = accepted_at
  where id = current_user_id;

  insert into public.user_roles (user_id, role)
  values (current_user_id, 'customer')
  on conflict do nothing;

  if p_account_kind = 'carrier' then
    insert into public.user_roles (user_id, role)
    values (current_user_id, 'carrier')
    on conflict do nothing;

    insert into public.carrier_profiles (
      carrier_id,
      licence_state,
      licence_expiry,
      primary_vehicle_type,
      vehicle_description,
      registration_number,
      refrigerated
    ) values (
      current_user_id,
      upper(trim(p_licence_state)),
      p_licence_expiry,
      p_vehicle_type,
      trim(p_vehicle_description),
      upper(trim(p_registration_number)),
      p_refrigerated
    )
    on conflict (carrier_id) do update
    set licence_state = excluded.licence_state,
        licence_expiry = excluded.licence_expiry,
        primary_vehicle_type = excluded.primary_vehicle_type,
        vehicle_description = excluded.vehicle_description,
        registration_number = excluded.registration_number,
        refrigerated = excluded.refrigerated;
  end if;

  if p_account_kind = 'business' then
    insert into public.business_profiles (owner_id, trading_name, abn)
    values (
      current_user_id,
      trim(p_business_name),
      regexp_replace(p_abn, '[^0-9]', '', 'g')
    )
    on conflict (owner_id) do update
    set trading_name = excluded.trading_name,
        abn = excluded.abn;
  end if;

  return public.get_my_onboarding_status();
end;
$$;

revoke all on function public.get_my_onboarding_status() from public;
grant execute on function public.get_my_onboarding_status() to authenticated;

revoke all on function public.complete_account_onboarding(
  text, text, text, text, text, boolean, text, date,
  public.vehicle_type, text, text, boolean, text, text
) from public;
grant execute on function public.complete_account_onboarding(
  text, text, text, text, text, boolean, text, date,
  public.vehicle_type, text, text, boolean, text, text
) to authenticated;

update public.profiles
set onboarding_completed_at = coalesce(onboarding_completed_at, created_at)
where full_name <> 'New ONYA member'
  and home_town <> 'Not set'
  and postcode <> '0000';
