-- Apply the participant-safe evidence helper to databases where the preceding
-- migration was already run.

create or replace function public.is_current_user_delivery_participant(
  p_request_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.delivery_assignments assignment
    where assignment.request_id = p_request_id
      and (
        assignment.customer_id = (select auth.uid())
        or assignment.carrier_id = (select auth.uid())
      )
  );
$$;

revoke all on function public.is_current_user_delivery_participant(uuid) from public;
grant execute on function public.is_current_user_delivery_participant(uuid)
  to authenticated;

drop policy if exists delivery_evidence_select_involved
  on public.delivery_evidence;
create policy delivery_evidence_select_involved
  on public.delivery_evidence for select
  to authenticated
  using (
    public.is_current_user_delivery_participant(request_id)
  );

drop policy if exists request_evidence_select_involved on storage.objects;
create policy request_evidence_select_involved
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'request-evidence'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.is_current_user_delivery_participant(
        ((storage.foldername(name))[2])::uuid
      )
    )
  );
