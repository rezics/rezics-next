WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::uuid generation,$5::bigint sequence,
         $6::uuid copy_tx,$7::text disposition,$8::jsonb proof,$9::uuid transaction_id
)
INSERT INTO library.identity_epoch_early_tombstone_ticket
  (partition_no,job_id,job_epoch,generation,sequence,copy_transaction_id,disposition,proof,transaction_id)
SELECT i.home,i.job,i.epoch,i.generation,i.sequence,i.copy_tx,i.disposition,i.proof,n.transaction_id
FROM input i
JOIN semantic.identity_epoch_job j ON (j.partition_no,j.job_id,j.epoch)=(i.home,i.job,i.epoch)
  AND j.state='pending' AND j.prearm_phase='claiming' AND j.cancellation_transaction_id IS NULL
JOIN semantic.identity_epoch_control control
  ON (control.partition_no,control.pending_job,control.pending_epoch)=(j.partition_no,j.job_id,j.epoch)
JOIN core.partition own ON own.partition_no=control.partition_no AND own.write_state='active' AND own.moved_to IS NULL
JOIN semantic.identity_epoch_input admitted ON (admitted.partition_no,admitted.job_id,admitted.generation)=(i.home,i.job,i.generation)
  AND admitted.prearm_cancelled_transaction_id IS NULL AND i.sequence<admitted.prearm_sequence
JOIN semantic.identity_epoch_prearm_custody copy
  ON (copy.partition_no,copy.job_id,copy.generation,copy.sequence,copy.transaction_id)
    =(i.home,i.job,i.generation,i.sequence,i.copy_tx)
  AND copy.directory_partition=admitted.control_partition AND NOT copy.empty
  AND copy.page_id::text=i.proof->>'pageId' AND copy.source_receipt=i.proof->'preparation'
JOIN semantic.identity_epoch_native_commit copied
  ON (copied.partition_no,copied.transaction_id)=(copy.partition_no,copy.transaction_id)
  AND copied.xmin=copy.xmin AND copied.purpose IN ('admission','identity-prearm')
  AND copied.epoch=own.epoch AND copied.position<=own.position
  AND copied.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(i.home,i.transaction_id)
  AND n.purpose='library-private-follow-counts' AND n.epoch=own.epoch
  AND n.position>copied.position AND n.xmin=pg_current_xact_id()::xid
WHERE i.proof->>'old'='retained' AND i.proof->>'otherHomes'='retained'
  AND NOT EXISTS (
    SELECT FROM library.identity_epoch_foreign_consumed_ticket t
    WHERE (t.partition_no,t.job_id,t.job_epoch,t.generation,t.sequence)=(i.home,i.job,i.epoch,i.generation,i.sequence)
  )
ON CONFLICT DO NOTHING
RETURNING transaction_id;
