WITH requested AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::integer unit
), next AS MATERIALIZED (
  SELECT r.account_id,r.partition_no,r.transaction_id,COALESCE(r.new_source_xid,r.xmin) AS source_xid
  FROM requested i JOIN library.identity_epoch_foreign_follow_recipient r
    ON (r.partition_no,r.job_id,r.job_epoch,r.unit)=(i.home,i.job,i.epoch,i.unit)
  WHERE r.disposition='NEW' AND (r.new_account_transaction_id IS NULL OR r.new_account_refresh)
  ORDER BY r.account_id LIMIT 1
)
SELECT r.account_id::text,r.transaction_id::text AS source_transaction,
       n.epoch AS source_epoch,n.position::text AS source_position
FROM next r
LEFT JOIN core.partition own ON own.partition_no=r.partition_no AND own.write_state='active' AND own.moved_to IS NULL
LEFT JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(r.partition_no,r.transaction_id)
  AND n.xmin=r.source_xid AND n.purpose='library-private-follow-counts'
  AND n.epoch=own.epoch AND n.position<=own.position
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid;
