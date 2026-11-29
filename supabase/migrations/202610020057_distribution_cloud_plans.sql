-- Cloud-backed campaign planning only. No runner bookings or payment writes.
create table public.distribution_campaigns (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  client_key text not null check (length(client_key) between 1 and 100),
  plan jsonb not null,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, client_key)
);
create index distribution_campaigns_owner_updated_idx
  on public.distribution_campaigns(owner_id, updated_at desc, id);
alter table public.distribution_campaigns enable row level security;
revoke all on public.distribution_campaigns from public, anon, authenticated;
grant select on public.distribution_campaigns to authenticated;
create policy distribution_campaigns_owner_read on public.distribution_campaigns
  for select to authenticated using (owner_id = (select auth.uid()));

create function public.save_distribution_campaign(
  p_owner_id uuid,
  p_client_key text,
  p_plan jsonb,
  p_expected_version integer default 0,
  p_import_only boolean default false
) returns public.distribution_campaigns
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  current_row public.distribution_campaigns;
  clean_plan jsonb;
  clean_areas jsonb := '[]'::jsonb;
  area jsonb;
  point jsonb;
  parsed_date date;
begin
  if caller is null then raise exception 'Sign in to save campaign plans' using errcode = '42501'; end if;
  if p_owner_id is distinct from caller then raise exception 'Your account changed. Reopen your campaign plans.' using errcode = '42501'; end if;
  if p_client_key is null or p_client_key !~ '^[a-zA-Z0-9_.-]{1,100}$'
    or p_expected_version is null or p_expected_version < 0 or p_import_only is null then
    raise exception 'Invalid campaign reference';
  end if;
  if p_plan is null or jsonb_typeof(p_plan) <> 'object' or octet_length(p_plan::text) > 1500000 then
    raise exception 'Invalid campaign plan';
  end if;
  if not (p_plan ?& array['name','areas','houses','units','pickup','date','material','notes','status'])
    or jsonb_typeof(p_plan->'name') <> 'string' or length(btrim(p_plan->>'name')) not between 1 and 160
    or jsonb_typeof(p_plan->'pickup') <> 'string' or length(p_plan->>'pickup') > 500
    or jsonb_typeof(p_plan->'notes') <> 'string' or length(p_plan->>'notes') > 4000
    or jsonb_typeof(p_plan->'date') <> 'string' or length(p_plan->>'date') > 10
    or jsonb_typeof(p_plan->'houses') <> 'boolean' or jsonb_typeof(p_plan->'units') <> 'boolean'
    or coalesce(p_plan->>'status', '') not in ('draft', 'planned')
    or coalesce(p_plan->>'material', '') not in ('Standard DL','A5','Folded','Envelope','Magnet','Booklet','Double flyer') then
    raise exception 'Check your campaign name, material and collection details';
  end if;
  if jsonb_typeof(p_plan->'areas') <> 'array' then raise exception 'Invalid delivery areas'; end if;
  if jsonb_array_length(p_plan->'areas') > 50 then raise exception 'Use at most 50 areas per campaign'; end if;
  for area in select value from jsonb_array_elements(p_plan->'areas') loop
    if jsonb_typeof(area) <> 'object' or not (area ?& array['id','name','points'])
      or jsonb_typeof(area->'id') <> 'string' or length(area->>'id') not between 1 and 100
      or jsonb_typeof(area->'name') <> 'string' or length(btrim(area->>'name')) not between 1 and 100
      or jsonb_typeof(area->'points') <> 'array' then raise exception 'Name each delivery area and add map points'; end if;
    if jsonb_array_length(area->'points') not between 3 and 500 then raise exception 'Areas need 3 to 500 map points'; end if;
    for point in select value from jsonb_array_elements(area->'points') loop
      if jsonb_typeof(point) <> 'array' then raise exception 'Invalid map point'; end if;
      if jsonb_array_length(point) <> 2 or jsonb_typeof(point->0) <> 'number' or jsonb_typeof(point->1) <> 'number' then raise exception 'Invalid map coordinate'; end if;
      if (point->>0)::numeric not between -180 and 180 or (point->>1)::numeric not between -90 and 90 then raise exception 'Map coordinate out of range'; end if;
    end loop;
    if (select count(distinct value) from jsonb_array_elements(area->'points')) < 3 then raise exception 'Choose three different map points'; end if;
    clean_areas := clean_areas || jsonb_build_array(jsonb_build_object('id', area->>'id', 'name', btrim(area->>'name'), 'points', area->'points'));
  end loop;
  if (select count(distinct value->>'id') from jsonb_array_elements(p_plan->'areas')) <> jsonb_array_length(p_plan->'areas') then raise exception 'Area identifiers must be unique'; end if;
  if p_plan->>'status' = 'planned' then
    if jsonb_array_length(p_plan->'areas') = 0 or not ((p_plan->>'houses')::boolean or (p_plan->>'units')::boolean)
      or length(btrim(p_plan->>'pickup')) = 0 or p_plan->>'date' !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Complete the audience, pickup address and collection date';
    end if;
    begin
      parsed_date := (p_plan->>'date')::date;
      if to_char(parsed_date, 'YYYY-MM-DD') <> p_plan->>'date' then raise exception 'Invalid date'; end if;
    exception when others then raise exception 'Choose a valid collection date'; end;
  end if;
  -- Store only the supported fields, never client-supplied ownership/payment state.
  clean_plan := jsonb_build_object(
    'name', btrim(p_plan->>'name'), 'areas', clean_areas,
    'houses', p_plan->'houses', 'units', p_plan->'units',
    'pickup', btrim(p_plan->>'pickup'), 'date', p_plan->>'date',
    'material', p_plan->>'material', 'notes', p_plan->>'notes', 'status', p_plan->>'status'
  );
  -- Serialise concurrent creation/updates for this owner/key, including legacy imports.
  perform pg_advisory_xact_lock(hashtextextended(caller::text || ':' || p_client_key, 0));
  select * into current_row from public.distribution_campaigns
    where owner_id = caller and client_key = p_client_key for update;
  if found then
    if p_import_only or current_row.plan = clean_plan then return current_row; end if;
    if current_row.version <> p_expected_version then
      raise exception 'This campaign changed on another device. Reopen the latest plan before saving.' using errcode = '40001';
    end if;
    update public.distribution_campaigns set plan = clean_plan, version = version + 1, updated_at = now()
      where id = current_row.id returning * into current_row;
  else
    if p_expected_version <> 0 then raise exception 'Campaign no longer available. Reload your plans.' using errcode = '40001'; end if;
    insert into public.distribution_campaigns(owner_id, client_key, plan)
      values (caller, p_client_key, clean_plan) returning * into current_row;
  end if;
  return current_row;
end;
$$;
revoke all on function public.save_distribution_campaign(uuid,text,jsonb,integer,boolean) from public, anon;
grant execute on function public.save_distribution_campaign(uuid,text,jsonb,integer,boolean) to authenticated;
