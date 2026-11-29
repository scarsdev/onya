-- A carrier can clean up an upload when metadata recording fails, but cannot
-- remove a photo once it is part of the participant-visible evidence ledger.

drop policy if exists request_evidence_delete_own_delivery_upload
  on storage.objects;
create policy request_evidence_delete_own_delivery_upload
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'request-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[3] = 'delivery'
    and exists (
      select 1
      from public.delivery_assignments assignment
      where assignment.request_id::text = (storage.foldername(name))[2]
        and assignment.carrier_id = (select auth.uid())
    )
    and not exists (
      select 1
      from public.delivery_evidence evidence
      where evidence.storage_path = name
    )
  );
