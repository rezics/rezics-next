-- Compare the exact slot and its scheduling ticket under the same locked job.
DELETE FROM core.local_history_work
WHERE job_id=:job_id::uuid AND locator=:locator::bytea AND receiver='library-resource'
  AND selected_original_id=:original_id::uuid AND partition_epoch=:epoch::integer AND next_attempt=:ticket::text::timestamptz
RETURNING job_id;
