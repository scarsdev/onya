insert into public.business_profiles (owner_id, trading_name, abn)
select
  profile.id,
  profile.full_name,
  '00000000000'
from public.profiles profile
where exists (
  select 1
  from public.business_run_templates template
  where template.owner_id = profile.id
)
and not exists (
  select 1
  from public.business_profiles business
  where business.owner_id = profile.id
)
on conflict do nothing;
