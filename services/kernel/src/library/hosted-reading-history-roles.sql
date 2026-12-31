-- At most the owner and a separately authorized principal. Read one
-- overflow row per copy. A previously minimized sibling needs its original
-- barrier, which the caller rechecks against the full receiving proof.
WITH copies(kind,key) AS (VALUES
  ('command-receipt/v1',:receipt::bytea),
  ('outbox-event/v1',:event::bytea)
)
SELECT c.kind, l.account_route AS "accountRoute", l.account_id AS "accountId", l.roles,
       l.minimizer_version AS version, l.state, l.proof_barrier AS proof,
       (SELECT e.at::text FROM access.erasure e
        WHERE e.route=l.account_route AND e.account_id=l.account_id AND e.version=1
        FOR SHARE OF e) AS "erasedAt"
FROM copies c CROSS JOIN LATERAL (
  SELECT * FROM core.history_locator r
  WHERE r.partition_no=:partition_no::integer AND r.artifact_type=c.kind AND r.locator=c.key
  ORDER BY r.account_route,r.account_id LIMIT 3 FOR SHARE OF r
) l
WHERE NOT EXISTS (
  SELECT FROM core.agent_identity_history_copy i
  WHERE i.partition_no=:partition_no::integer AND i.artifact_type=c.kind AND i.locator=c.key
);
