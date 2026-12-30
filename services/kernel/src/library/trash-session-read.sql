SELECT s.subject_id, s.version_subject_id, s.started_at::text AS started, s.journal_reflection
FROM library.progress_session s
WHERE s.route=:route::integer AND s.account_id=:account_id::uuid AND s.session_id=:session_id::uuid
  AND s.state='retired' AND s.transaction_id=:deletion_id::uuid
LIMIT 1;
