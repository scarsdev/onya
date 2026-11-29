-- Read-only regression checks against the local database; no delivery mutations.
begin;
do $$
declare
  participant record;
  expected_count integer;
  actual_count integer;
begin
  if has_function_privilege('anon', 'public.get_my_account_activity()', 'execute') then
    raise exception 'Anonymous users must not access account activity';
  end if;
  if has_table_privilege('authenticated', 'public.delivery_verifications', 'select') then
    raise exception 'Account stats must not expose the private verification table';
  end if;
  if not has_function_privilege('authenticated', 'public.get_my_account_activity()', 'execute') then
    raise exception 'Signed-in users need the account activity feed';
  end if;
  for participant in (
    select customer_id as id from public.delivery_assignments
    union select carrier_id as id from public.delivery_assignments
  ) loop
    perform set_config('request.jwt.claim.sub', participant.id::text, true);
    select count(*) into expected_count from public.delivery_assignments
      where customer_id = participant.id or carrier_id = participant.id;
    select count(*) into actual_count from public.get_my_account_activity();
    if actual_count <> expected_count then raise exception 'Participant account activity count mismatch'; end if;
    if exists (
      select 1 from public.get_my_account_activity() activity
      join public.protected_payments payment on payment.request_id = activity.request_id
      where activity.carrier_paid_cents is distinct from case
        when payment.provider = 'development' and payment.state = 'released'
         and payment.carrier_paid_cents = 0 and payment.customer_refund_cents = 0
        then payment.carrier_earning_cents else payment.carrier_paid_cents end
    ) then raise exception 'Released earnings differ from the payment ledger'; end if;
    if exists (
      select 1 from public.get_my_account_activity() activity
      join public.delivery_assignments assignment on assignment.request_id = activity.request_id
      where assignment.customer_id <> participant.id and assignment.carrier_id <> participant.id
    ) then raise exception 'Account activity leaked another participant job'; end if;
    if exists (
      select 1 from public.get_my_account_activity() activity
      join public.delivery_assignments assignment on assignment.request_id = activity.request_id
      where activity.my_role <> case when assignment.customer_id = participant.id then 'customer' else 'carrier' end
    ) then raise exception 'Account activity role mismatch'; end if;
  end loop;
  perform set_config('request.jwt.claim.sub', '', true);
  if exists (select 1 from public.get_my_account_activity()) then
    raise exception 'A missing user identity must return no account data';
  end if;
  raise notice 'Account progress privacy checks passed';
end;
$$;
rollback;
