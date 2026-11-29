\set ON_ERROR_STOP on

begin;

-- Keep the eligible seeded fixture recent inside this rollback-only test.
-- Local walkthroughs can add completed deliveries; eligibility is 25 OR MORE.
update public.carrier_performance_history
set last_completed_at = now()
where carrier_id in (
  '10000000-0000-0000-0000-000000000002',
  '10000000-0000-0000-0000-000000000005'
);

do $$
declare
  jade record;
  lachlan record;
  before_subscription boolean;
  after_subscription boolean;
begin
  select *
  into jade
  from public.get_carrier_trust_profile(
    '10000000-0000-0000-0000-000000000002'
  );

  if jade.completed_deliveries < 25
     or jade.completion_rate < 0.95
     or jade.average_rating < 4.7
     or jade.is_power_carrier is not true
     or not ('power_carrier' = any(jade.earned_badges)) then
    raise exception 'Eligible carrier did not earn Power Carrier';
  end if;

  select *
  into lachlan
  from public.get_carrier_trust_profile(
    '10000000-0000-0000-0000-000000000005'
  );

  if lachlan.is_power_carrier is not false
     or lachlan.unresolved_serious_disputes < 1 then
    raise exception 'Serious unresolved dispute did not block Power Carrier';
  end if;

  before_subscription := lachlan.is_power_carrier;

  insert into public.business_profiles (owner_id, trading_name, abn)
  values (
    '10000000-0000-0000-0000-000000000005',
    'Lachlan Test Logistics',
    '00000000000'
  )
  on conflict (owner_id) do nothing;

  insert into public.business_subscriptions (
    business_owner_id,
    status
  ) values (
    '10000000-0000-0000-0000-000000000005',
    'active'
  )
  on conflict (business_owner_id) do update set status = 'active';

  select is_power_carrier
  into after_subscription
  from public.get_carrier_trust_profile(
    '10000000-0000-0000-0000-000000000005'
  );

  if before_subscription is distinct from after_subscription then
    raise exception 'Paid subscription changed earned trust eligibility';
  end if;
end;
$$;

select set_config(
  'request.jwt.claim.sub',
  '10000000-0000-0000-0000-000000000002',
  true
);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

do $$
begin
  begin
    update public.carrier_performance_history
    set completed_deliveries = 100
    where carrier_id = (select auth.uid());
    raise exception 'Authenticated carrier unexpectedly changed badge evidence';
  exception
    when insufficient_privilege then null;
  end;
end;
$$;

reset role;
rollback;

select 'earned trust badge integration passed' as result;
