-- Main and Platform each own one shared-history proof. Show a combined
-- disposition only after both receipts exist at the same immutable barrier.
WITH observed AS (
  SELECT e.version, e.at, e.completed_at, e.workflow_until,
    (EXISTS (SELECT FROM access.erasure_late_item l
             WHERE l.route=e.route AND l.account_id=e.account_id AND l.resolved_at IS NULL)
       OR COALESCE(d.late_items, false)) AS late,
    ((e.completed_at IS NULL OR d.account_id IS NOT NULL) AND
     EXISTS (SELECT FROM access.main_erasure_receiving WHERE partition_no=0 AND singleton)) AS split,
    COALESCE(d.outcomes, '{}'::jsonb) AS remote,
    COALESCE((SELECT jsonb_object_agg(a.participant, jsonb_build_object('outcome', a.outcome,
                       'retained', a.retained, 'resolutions', a.resolutions))
              FROM access.erasure_acknowledgement a
              WHERE a.route=e.route AND a.account_id=e.account_id), '{}'::jsonb) AS native
  FROM access.erasure e
  LEFT JOIN access.main_erasure_evidence d ON d.route=e.route AND d.account_id=e.account_id
      AND d.version=e.version AND d.at=e.at
  WHERE e.route=:route::integer AND e.account_id=:account_id::uuid
)
SELECT statement_timestamp()::text AS "readAt", version, at::text, completed_at::text AS "completedAt",
       workflow_until::text AS "workflowUntil", late AS "lateItems",
       CASE WHEN split THEN
         (remote-'shared-history'-'access'-'auth') ||
         jsonb_strip_nulls(jsonb_build_object('access',native->'access','auth',native->'auth',
           'shared-history', CASE
             WHEN native->'shared-history' IS NULL OR remote->'shared-history' IS NULL THEN NULL
             WHEN (native->'shared-history'->>'outcome')='erased' THEN native->'shared-history'
             ELSE remote->'shared-history' END))
       ELSE native END AS outcomes
FROM observed;
