SELECT EXISTS (
  SELECT 1 FROM library.progress_session
  WHERE route = :route::integer AND account_id = :account_id::uuid
    AND state <> 'retired' AND subject_id = :subject_id::uuid
    AND session_id IS DISTINCT FROM :exclude_session_id::nullable(uuid)
  LIMIT 1
) AS "subjectHistory",
EXISTS (
  SELECT 1 FROM library.progress_session
  WHERE route = :route::integer AND account_id = :account_id::uuid
    AND state <> 'retired' AND version_subject_id IS NOT NULL
    AND version_subject_id = :subject_id::uuid
    AND session_id IS DISTINCT FROM :exclude_session_id::nullable(uuid)
  LIMIT 1
) AS "versionHistory";
