-- unbound: terminal once published, or once native pre-arm cancellation has closed every input.
SELECT CASE
 WHEN j.state='published' AND control.published_epoch>=j.epoch THEN 'published'
 WHEN j.state IN ('cancelling','cancelled') AND EXISTS (
   SELECT 1 FROM semantic.identity_epoch_prearm_decision d
   JOIN semantic.identity_epoch_native_commit n
    ON (n.partition_no,n.transaction_id)=(d.partition_no,d.transaction_id)
    AND n.xmin=d.xmin AND n.purpose='identity-prearm-cancel'
    AND n.epoch=p.epoch AND n.position<=p.position
    AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
   WHERE (d.partition_no,d.job_id,d.job_epoch,d.stage)=(j.partition_no,j.job_id,j.epoch,'cancelled')
    AND d.scope_digest=j.scope_digest AND d.transaction_id=j.cancellation_transaction_id
 ) AND NOT EXISTS (
   SELECT 1 FROM semantic.identity_epoch_input i
   WHERE (i.partition_no,i.job_id)=(j.partition_no,j.job_id)
    AND i.prearm_cancelled_transaction_id IS NULL
   ORDER BY i.terminal LIMIT 1
 ) THEN 'cancelled'
 END AS outcome
FROM semantic.identity_epoch_job j
JOIN semantic.identity_epoch_control control USING(partition_no)
JOIN core.partition p USING(partition_no)
WHERE (j.partition_no,j.job_id,j.epoch)=($1,$2,$3)
 AND p.write_state='active' AND p.moved_to IS NULL
 AND j.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid;
