-- Isolated fixtures; everything, including auth users, is rolled back.
begin;

create function pg_temp.assert_true(value boolean, message text) returns void
language plpgsql as $$ begin
  if value is distinct from true then raise exception '%', message; end if;
end; $$;
create function pg_temp.expect_error(statement text, expected_state text) returns void
language plpgsql as $$ declare caught boolean := false; begin
  begin execute statement;
  exception when others then
    if sqlstate <> expected_state then raise exception 'Expected SQLSTATE %, received %: %', expected_state, sqlstate, sqlerrm; end if;
    caught := true;
  end;
  if not caught then raise exception 'Statement unexpectedly succeeded'; end if;
end; $$;

insert into auth.users(id, email, raw_user_meta_data, created_at, updated_at) values
  ('f0000000-0000-4000-a000-000000000571', 'campaign-owner-test@example.invalid', '{"full_name":"Campaign test owner"}', now(), now()),
  ('f0000000-0000-4000-a000-000000000572', 'campaign-other-test@example.invalid', '{"full_name":"Campaign test other"}', now(), now());

select pg_temp.assert_true(not has_table_privilege('anon', 'public.distribution_campaigns', 'select'), 'Anonymous table access');
select pg_temp.assert_true(not has_table_privilege('authenticated', 'public.distribution_campaigns', 'insert,update,delete'), 'Direct client writes must be denied');
select pg_temp.assert_true(not has_function_privilege('anon', 'public.save_distribution_campaign(uuid,text,jsonb,integer,boolean)', 'execute'), 'Anonymous RPC access');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-a000-000000000571', true);
do $$
declare
  owner_id uuid := 'f0000000-0000-4000-a000-000000000571';
  plan jsonb := '{"name":"Pilot draft","areas":[],"houses":true,"units":true,"pickup":"","date":"","material":"Standard DL","notes":"","status":"draft"}';
  complete_plan jsonb;
  saved public.distribution_campaigns;
begin
  saved := public.save_distribution_campaign(owner_id, 'test-plan', plan);
  perform pg_temp.assert_true(saved.version = 1 and saved.owner_id = owner_id, 'Draft owner/version');
  perform pg_temp.assert_true((select count(*) = 1 from public.distribution_campaigns), 'Owner cannot read own draft');
  saved := public.save_distribution_campaign(owner_id, 'test-plan', plan, 0);
  perform pg_temp.assert_true(saved.version = 1, 'Identical retry changed the version');
  saved := public.save_distribution_campaign(owner_id, 'test-plan', plan || '{"name":"Newer cloud plan"}', 1);
  perform pg_temp.assert_true(saved.version = 2, 'Update did not increment version');
  saved := public.save_distribution_campaign(owner_id, 'test-plan', plan, 0, true);
  perform pg_temp.assert_true(saved.version = 2 and saved.plan->>'name' = 'Newer cloud plan', 'Legacy import overwrote newer content');
  perform pg_temp.expect_error(format('select public.save_distribution_campaign(%L,%L,%L::jsonb,1)', owner_id, 'test-plan', plan), 'PT409');
  perform pg_temp.expect_error(format('select public.save_distribution_campaign(%L,%L,%L::jsonb)', 'f0000000-0000-4000-a000-000000000572', 'test-plan', plan), '42501');
  perform pg_temp.expect_error(format('select public.save_distribution_campaign(%L,%L,%L::jsonb)', owner_id, 'invalid', plan || '{"status":"published"}'), 'P0001');
  complete_plan := plan || '{"status":"planned","pickup":"1 Test Street","date":"2026-10-09","areas":[{"id":"a","name":" North ","points":[[153,-29],[154,-29],[153,-28]],"extra":"discard"}]}';
  saved := public.save_distribution_campaign(owner_id, 'complete-plan', complete_plan || '{"owner_id":"attacker","paid":true}');
  perform pg_temp.assert_true(saved.plan->>'status' = 'planned', 'Complete plan could not be saved');
  perform pg_temp.assert_true(saved.plan->'areas'->0->>'name' = 'North', 'Area name not normalised');
  perform pg_temp.assert_true(not (saved.plan ? 'paid') and not (saved.plan ? 'owner_id') and not ((saved.plan->'areas'->0) ? 'extra'), 'Unexpected client fields stored');
  perform pg_temp.expect_error(format('select public.save_distribution_campaign(%L,%L,%L::jsonb)', owner_id, 'invalid', complete_plan || '{"date":"2026-02-30"}'), 'P0001');
  perform pg_temp.expect_error(format('select public.save_distribution_campaign(%L,%L,%L::jsonb)', owner_id, 'invalid', complete_plan || '{"houses":false,"units":false}'), 'P0001');
  perform pg_temp.expect_error(format('select public.save_distribution_campaign(%L,%L,%L::jsonb)', owner_id, 'invalid', jsonb_set(complete_plan, '{areas,0,points,0,0}', '181')), 'P0001');
  perform pg_temp.expect_error(format('select public.save_distribution_campaign(%L,%L,%L::jsonb)', owner_id, 'invalid', jsonb_set(complete_plan, '{areas,0,points}', '[[0,0],[0,0],[0,0]]')), 'P0001');
  perform pg_temp.expect_error(format('select public.save_distribution_campaign(%L,%L,%L::jsonb)', owner_id, 'invalid', jsonb_set(complete_plan, '{areas}', jsonb_build_array(complete_plan->'areas'->0, complete_plan->'areas'->0))), 'P0001');
end; $$;

select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-a000-000000000572', true);
select pg_temp.assert_true((select count(*) = 0 from public.distribution_campaigns), 'Another user can read private campaigns');
select pg_temp.expect_error('update public.distribution_campaigns set version = 999', '42501');
select set_config('request.jwt.claim.sub', '', true);
select pg_temp.assert_true((select count(*) = 0 from public.distribution_campaigns), 'Missing identity can read campaigns');
select pg_temp.expect_error($sql$select public.save_distribution_campaign('f0000000-0000-4000-a000-000000000571', 'test', '{}')$sql$, '42501');

reset role;
do $$ begin raise notice 'Campaign ownership, validation, retry, import and conflict checks passed'; end; $$;
rollback;
