WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint job_epoch,$4::uuid generation,$5::bigint sequence,
         $6::uuid early_tx,$7::uuid copy_tx,$8::text proof_digest,$9::integer source_partition,
         $10::integer source_epoch,$11::bigint source_position,$12::uuid source_tx,$13::uuid transaction_id
)
INSERT INTO library.identity_epoch_early_tombstone_adoption
  (partition_no,job_id,job_epoch,generation,sequence,early_transaction_id,copy_transaction_id,proof_digest,
   source_partition,source_epoch,source_position,source_transaction_id,transaction_id)
SELECT i.home,i.job,i.job_epoch,i.generation,i.sequence,i.early_tx,i.copy_tx,i.proof_digest,
       i.source_partition,i.source_epoch,i.source_position,i.source_tx,i.transaction_id
FROM input i
JOIN semantic.identity_epoch_job j ON (j.partition_no,j.job_id,j.epoch)=(i.home,i.job,i.job_epoch)
  AND j.state='pending' AND j.prearm_phase='claiming' AND j.cancellation_transaction_id IS NULL
JOIN semantic.identity_epoch_control c
  ON (c.partition_no,c.pending_job,c.pending_epoch)=(j.partition_no,j.job_id,j.epoch)
JOIN core.partition o ON o.partition_no=c.partition_no AND o.write_state='active' AND o.moved_to IS NULL
JOIN semantic.identity_epoch_input d ON (d.partition_no,d.job_id,d.generation)=(i.home,i.job,i.generation)
  AND d.prearm_cancelled_transaction_id IS NULL AND i.sequence<d.prearm_sequence
JOIN semantic.identity_epoch_prearm_custody p
  ON (p.partition_no,p.job_id,p.generation,p.sequence,p.transaction_id)=(i.home,i.job,i.generation,i.sequence,i.copy_tx)
  AND p.directory_partition=d.control_partition AND NOT p.empty
JOIN library.identity_epoch_early_tombstone_ticket t
  ON (t.partition_no,t.job_id,t.job_epoch,t.generation,t.sequence,t.transaction_id,t.copy_transaction_id)
    =(i.home,i.job,i.job_epoch,i.generation,i.sequence,i.early_tx,i.copy_tx)
  AND t.disposition='tombstone-wins' AND t.proof->>'old'='retained' AND t.proof->>'otherHomes'='retained'
  AND t.proof#>'{source,plan}'='null'::jsonb AND t.proof#>'{source,seal}'='null'::jsonb
  AND p.page_id::text=t.proof->>'pageId' AND p.source_receipt=t.proof->'preparation'
  AND t.proof#>>'{preparation,partition}'=i.source_partition::text
  AND t.proof#>>'{preparation,epoch}'=i.source_epoch::text
  AND i.source_position>(t.proof#>>'{preparation,position}')::bigint
JOIN semantic.identity_epoch_native_commit copied
  ON (copied.partition_no,copied.transaction_id)=(p.partition_no,p.transaction_id)
  AND copied.xmin=p.xmin AND copied.purpose IN ('admission','identity-prearm')
  AND copied.epoch=o.epoch AND copied.position<=o.position
JOIN semantic.identity_epoch_native_commit early
  ON (early.partition_no,early.transaction_id)=(t.partition_no,t.transaction_id)
  AND early.xmin=t.xmin AND early.purpose='library-private-follow-counts'
  AND early.epoch=o.epoch AND early.position BETWEEN copied.position+1 AND o.position
  AND early.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id)=(i.home,i.transaction_id)
  AND n.purpose='library-private-follow-counts' AND n.epoch=o.epoch AND n.position>early.position
  AND n.xmin=pg_current_xact_id()::xid
WHERE NOT EXISTS (
  SELECT 1 FROM library.identity_epoch_foreign_consumed_ticket positive
  WHERE (positive.partition_no,positive.job_id,positive.job_epoch,positive.generation,positive.sequence)
    =(i.home,i.job,i.job_epoch,i.generation,i.sequence)
)
ON CONFLICT DO NOTHING
RETURNING transaction_id;
