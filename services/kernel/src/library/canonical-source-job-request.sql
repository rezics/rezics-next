-- Re-arm work requested during a page without invalidating the current worker's lease.
INSERT INTO library.canonical_source_job AS job (route, account_id, collection_id)
VALUES (:route::int, :account_id::uuid, :collection_id::uuid)
ON CONFLICT (route,account_id,collection_id) DO UPDATE
SET pending = true,
    due_at = CASE WHEN job.attempt IS NULL THEN LEAST(job.due_at, statement_timestamp()) ELSE job.due_at END;
