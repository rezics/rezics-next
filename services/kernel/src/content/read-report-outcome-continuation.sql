SELECT w.decision_id AS work_id, d.decision_id, d.decider_account_id,
       CASE WHEN w.subject_id IS NULL THEN d.target_kind ELSE 'subject' END AS target_kind,
       COALESCE(w.subject_id, d.target_id) AS target_id,
       COALESCE(d.manuscript_revision_id, d.revision_id) AS revision_id,
       to_char(w.decided_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS decided_at,
       to_char(w.after_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS after_at, w.after_id
FROM content.report_outcome_work AS w
LEFT JOIN content.moderation_decision AS d
  ON w.subject_id IS NULL AND (d.route, d.decision_id) = (w.route, w.decision_id)
WHERE w.route = :route::integer AND w.continuation_id = :continuation_id::uuid
LIMIT 1;
