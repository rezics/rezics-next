-- Only a committed replacement with its exact account-owned destination is transferable.
WITH requested AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::integer unit,$5::text binding,
         $6::integer account_route,$7::uuid account_id,$8::uuid original,$9::integer target_route
)
SELECT r.target_id::text,r.revision::text,r.eligible,n.epoch,n.position::text,n.transaction_id::text
FROM requested i JOIN library.identity_epoch_foreign_follow_new_account r
  ON (r.partition_no,r.job_id,r.job_epoch,r.unit,r.binding_digest)=(i.home,i.job,i.epoch,i.unit,i.binding)
LEFT JOIN core.partition own ON own.partition_no=r.partition_no AND own.write_state='active' AND own.moved_to IS NULL
LEFT JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(r.partition_no,r.transaction_id)
  AND n.xmin=r.xmin AND n.purpose='library-private-follow-counts'
  AND n.epoch=own.epoch AND n.position<=own.position
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  AND EXISTS (SELECT 1 FROM library.follow_count_destination d
   WHERE (d.route,d.account_id,d.target_type,d.original_id,d.destination_route,d.destination_id)
     =(i.account_route,i.account_id,'subject',i.original,i.target_route,r.target_id));
