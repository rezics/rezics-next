WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::integer unit
), next AS MATERIALIZED (
  SELECT r.*,r.xmin AS target_copy_xid
  FROM input i JOIN library.identity_epoch_foreign_follow_recipient r
    ON (r.partition_no,r.job_id,r.job_epoch,r.unit)=(i.home,i.job,i.epoch,i.unit)
  WHERE r.disposition='NEW' AND r.new_account_ack_transaction_id IS NULL
  ORDER BY r.account_id LIMIT 1
)
SELECT r.account_id::text,r.transaction_id::text AS original_tx,
       original.epoch AS original_epoch,original.position::text AS original_position,
       r.new_account_partition,r.new_account_epoch,r.new_account_position::text,r.new_account_transaction_id::text,
       r.new_account_revision::text,r.new_account_eligible,
       account_copy.transaction_id::text AS copy_tx,account_copy.epoch AS copy_epoch,
       account_copy.position::text AS copy_position,
       r.new_target_partition,r.new_target_epoch,r.new_target_position::text,r.new_target_transaction_id::text,
       target_copy.transaction_id::text AS target_copy_tx,target_copy.epoch AS target_copy_epoch,
       target_copy.position::text AS target_copy_position
FROM next r
LEFT JOIN core.partition own
  ON own.partition_no=r.partition_no AND own.write_state='active' AND own.moved_to IS NULL
LEFT JOIN semantic.identity_epoch_native_commit original
  ON (original.partition_no,original.transaction_id)=(r.partition_no,r.transaction_id)
  AND original.xmin=r.new_source_xid AND original.purpose='library-private-follow-counts'
  AND original.epoch=own.epoch AND original.position<=own.position
  AND original.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
LEFT JOIN semantic.identity_epoch_native_commit account_copy
  ON (account_copy.partition_no,account_copy.transaction_id)=(r.partition_no,r.new_copy_transaction_id)
  AND account_copy.xmin=r.new_account_copy_xid AND account_copy.purpose='library-private-follow-counts'
  AND account_copy.epoch=own.epoch AND account_copy.position<=own.position AND account_copy.position>original.position
  AND account_copy.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
LEFT JOIN semantic.identity_epoch_native_commit target_copy
  ON (target_copy.partition_no,target_copy.transaction_id)=(r.partition_no,r.new_target_copy_transaction_id)
  AND target_copy.xmin=r.target_copy_xid AND target_copy.purpose='library-private-follow-counts'
  AND target_copy.epoch=own.epoch AND target_copy.position<=own.position AND target_copy.position>account_copy.position
  AND target_copy.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid;
