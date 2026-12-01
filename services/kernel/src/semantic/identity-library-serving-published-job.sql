-- Released exact job-home proof before Library may install the selected serving cut.
SELECT 1
FROM semantic.identity_epoch_job j
JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(j.partition_no,j.recorded_transaction_id)
  AND n.purpose='admission'
JOIN core.partition p ON p.partition_no=j.partition_no AND p.write_state='active'
  AND p.moved_to IS NULL AND p.epoch=n.epoch AND p.position>=n.position
JOIN semantic.identity_epoch_control c ON c.partition_no=j.partition_no
WHERE (j.partition_no,j.job_id,j.epoch,j.scope_digest,j.recorded_transaction_id)=($1,$2,$3,$4,$5)
  AND j.state='published' AND c.published_epoch>=j.epoch AND c.pending_job IS DISTINCT FROM j.job_id;
