SELECT route, log_id AS id, account_id AS "accountId", session_id AS "sessionId", subject_id AS "subjectId",
       session_state AS "sessionState", started_at::text AS "startedAt", completed_at::text AS "completedAt", note,
       published_at::text AS "publishedAt", transaction_id AS "transactionId", revision, deleted,
       deletion_id AS "deletionId", deleted_at::text AS "deletedAt", restore_until::text AS "restoreUntil",
       coalesce(library.trash_deadline(route, account_id, 'library_published_log', log_id, deletion_id) <= :time::timestamptz, true) AS expired
FROM library.published_log
WHERE route = :route AND log_id = :log_id AND account_id = :account_id
FOR UPDATE;
