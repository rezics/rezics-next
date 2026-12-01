-- The cancellation decision authorizes the close sequence. Source delivery
-- accepts the subsequently committed job-home closure, not that decision.
SELECT closed.partition_no,closed.transaction_id,closed.epoch,closed.position::text
FROM semantic.identity_epoch_job j
JOIN semantic.identity_epoch_prearm_decision d
  ON (d.partition_no,d.job_id,d.job_epoch,d.scope_digest)=(j.partition_no,j.job_id,j.epoch,j.scope_digest)
  AND d.stage='cancelled'
JOIN semantic.identity_epoch_native_commit decision
  ON (decision.partition_no,decision.transaction_id)=(d.partition_no,d.transaction_id)
  AND decision.transaction_id=j.cancellation_transaction_id AND decision.purpose='identity-prearm-cancel'
  AND decision.xmin=d.xmin
JOIN semantic.identity_epoch_admission_receipt r
  ON (r.partition_no,r.job_id,r.job_epoch,r.scope_digest)=(j.partition_no,j.job_id,j.epoch,j.scope_digest)
  AND r.stage='closed' AND r.version=1
JOIN semantic.identity_epoch_native_commit closed
  ON (closed.partition_no,closed.transaction_id,closed.epoch,closed.position)
    =(r.partition_no,r.transaction_id,r.native_epoch,r.native_position)
  AND closed.purpose='admission' AND closed.xmin=r.xmin
  AND closed.epoch=decision.epoch AND closed.position>decision.position
JOIN core.partition p
  ON p.partition_no=closed.partition_no AND p.epoch=closed.epoch AND p.position>=closed.position
  AND p.write_state='active' AND p.moved_to IS NULL
WHERE (j.partition_no,j.job_id,j.epoch)=($1,$2,$3) AND j.state='cancelling'
  AND decision.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  AND closed.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid;
