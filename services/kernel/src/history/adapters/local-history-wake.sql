-- One locked job and its indexed outstanding local copies.
UPDATE core.preference_history_job SET phase='scan',scan_partition=partition_no,scan_type=NULL,
  scan_locator=NULL,gap=NULL,next_run=now()
WHERE job_id=:job_id::uuid AND phase='pending' AND gap=:gap::text
  AND NOT EXISTS (SELECT 1 FROM core.local_history_work WHERE job_id=:job_id::uuid);
