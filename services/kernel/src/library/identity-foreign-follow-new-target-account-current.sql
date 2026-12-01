-- Reopen the current account owner's native replacement and the exact outgoing locator together.
WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::integer unit,$5::text binding,
         $6::integer account_route,$7::uuid account_id,$8::uuid original,$9::integer target_route,
         $10::uuid target_id,$11::integer receipt_epoch,$12::bigint receipt_position,$13::uuid receipt_transaction,
         $14::bigint revision,$15::boolean eligible
)
SELECT 1
FROM input i
JOIN library.identity_epoch_foreign_follow_new_account r
  ON (r.partition_no,r.job_id,r.job_epoch,r.unit,r.binding_digest,r.target_id,r.revision,r.eligible)
    =(i.home,i.job,i.epoch,i.unit,i.binding,i.target_id,i.revision,i.eligible)
JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id,n.epoch,n.position)=(r.partition_no,i.receipt_transaction,i.receipt_epoch,i.receipt_position)
 AND r.transaction_id=n.transaction_id AND r.xmin=n.xmin AND n.purpose='library-private-follow-counts'
 AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN core.partition own ON own.partition_no=n.partition_no AND own.epoch=n.epoch AND own.position>=n.position
 AND own.write_state='active' AND own.moved_to IS NULL
JOIN access.account a ON (a.route,a.account_id)=(i.account_route,i.account_id)
JOIN library.follow_count_source s
 ON (s.route,s.account_id,s.target_type,s.target_id,s.revision,s.desired_eligible)
   =(i.account_route,i.account_id,'subject',i.original,r.revision,r.eligible)
JOIN library.follow_count_destination d
 ON (d.route,d.account_id,d.target_type,d.original_id,d.destination_route,d.destination_id)
   =(s.route,s.account_id,s.target_type,s.target_id,i.target_route,i.target_id)
LEFT JOIN library.follow f ON (f.route,f.account_id,f.target_id)=(s.route,s.account_id,s.target_id)
WHERE NOT (a.state='deleted' AND a.authn_fenced)
  AND s.source_following=COALESCE(f.target_type='subject' AND f.state='following',false)
  AND s.desired_eligible=(a.state='active' AND NOT a.authn_fenced AND s.source_following);
