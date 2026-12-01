WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::uuid generation,$5::bigint sequence,
         $6::uuid directory_tx,$7::uuid positive_tx,$8::text previous_digest,$9::text digest,$10::uuid transaction_id,
         $11::text previous_owner_winner_digest,$12::text owner_winner_digest
)
INSERT INTO library.identity_epoch_directory_sealed_first_apply AS saved
  (partition_no,job_id,job_epoch,generation,sequence,directory_transaction_id,positive_ticket_transaction_id,digest,
   transaction_id,owner_winner_digest)
SELECT i.home,i.job,i.epoch,i.generation,i.sequence,i.directory_tx,i.positive_tx,i.digest,n.transaction_id,
       i.owner_winner_digest
FROM input i
JOIN semantic.identity_epoch_job j ON (j.partition_no,j.job_id,j.epoch)=(i.home,i.job,i.epoch)
  AND j.state='pending' AND j.prearm_phase='claiming' AND j.cancellation_transaction_id IS NULL
JOIN semantic.identity_epoch_control control
  ON (control.partition_no,control.pending_job,control.pending_epoch)=(j.partition_no,j.job_id,j.epoch)
JOIN core.partition own ON own.partition_no=control.partition_no AND own.write_state='active' AND own.moved_to IS NULL
JOIN library.identity_epoch_admitted_directory_positive dirs
  ON (dirs.partition_no,dirs.job_id,dirs.job_epoch,dirs.transaction_id)=(i.home,i.job,i.epoch,i.directory_tx)
  AND dirs.scope_digest=j.scope_digest
  AND dirs.proof->>'admissionTransaction'=j.recorded_transaction_id::text
  AND dirs.proof->'admissionSeal'->>'transactionId'=j.prearm_transaction_id::text
JOIN semantic.identity_epoch_native_commit directory_commit
  ON (directory_commit.partition_no,directory_commit.transaction_id)=(dirs.partition_no,dirs.transaction_id)
  AND directory_commit.purpose='library-private-follow-counts' AND directory_commit.xmin=dirs.xmin
  AND directory_commit.epoch=own.epoch AND directory_commit.position<=own.position
  AND directory_commit.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN library.identity_epoch_foreign_consumed_ticket ticket
  ON (ticket.partition_no,ticket.job_id,ticket.job_epoch,ticket.generation,ticket.sequence,ticket.transaction_id)
    =(i.home,i.job,i.epoch,i.generation,i.sequence,i.positive_tx)
JOIN semantic.identity_epoch_native_commit ticket_commit
  ON (ticket_commit.partition_no,ticket_commit.transaction_id)=(ticket.partition_no,ticket.transaction_id)
  AND ticket_commit.purpose='library-private-follow-counts' AND ticket_commit.xmin=ticket.xmin
  AND ticket_commit.epoch=own.epoch AND ticket_commit.position<directory_commit.position
  AND ticket_commit.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(i.home,i.transaction_id)
  AND n.purpose='library-private-follow-counts' AND n.epoch=own.epoch
  AND n.position>directory_commit.position AND n.xmin=pg_current_xact_id()::xid
WHERE EXISTS (
  SELECT 1 FROM jsonb_array_elements(dirs.proof->'consumed') AS input_end
  WHERE input_end->>'generation'=i.generation::text
    AND ((input_end->>'sequence')::numeric>i.sequence OR
         ((input_end->>'sequence')::numeric=i.sequence
          AND input_end->'native'->>'transactionId'=i.positive_tx::text
          AND input_end->>'copyTransactionId'=ticket.copy_transaction_id::text))
)
AND (i.owner_winner_digest IS NOT NULL) =
    (ticket.owner_winner IS NOT NULL AND (i.sequence=1 OR i.previous_owner_winner_digest IS NOT NULL))
AND ((i.sequence=1 AND i.previous_digest IS NULL AND i.previous_owner_winner_digest IS NULL) OR EXISTS (
  SELECT 1 FROM library.identity_epoch_directory_sealed_first_apply prior
  JOIN semantic.identity_epoch_native_commit previous_commit
    ON (previous_commit.partition_no,previous_commit.transaction_id)=(prior.partition_no,prior.transaction_id)
    AND previous_commit.xmin=prior.xmin AND previous_commit.purpose='library-private-follow-counts'
    AND previous_commit.epoch=own.epoch AND previous_commit.position<n.position
    AND previous_commit.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  WHERE (prior.partition_no,prior.job_id,prior.job_epoch,prior.generation)=(i.home,i.job,i.epoch,i.generation)
    AND (prior.sequence,prior.directory_transaction_id,prior.digest)=(i.sequence-1,i.directory_tx,i.previous_digest)
    AND prior.owner_winner_digest IS NOT DISTINCT FROM i.previous_owner_winner_digest
))
ON CONFLICT (partition_no,job_id,job_epoch,generation) DO UPDATE
SET sequence=excluded.sequence,positive_ticket_transaction_id=excluded.positive_ticket_transaction_id,
    digest=excluded.digest,transaction_id=excluded.transaction_id,owner_winner_digest=excluded.owner_winner_digest
WHERE saved.directory_transaction_id=excluded.directory_transaction_id AND saved.sequence+1=excluded.sequence
  AND saved.digest=(SELECT previous_digest FROM input)
  AND saved.owner_winner_digest IS NOT DISTINCT FROM (SELECT previous_owner_winner_digest FROM input)
RETURNING transaction_id;
