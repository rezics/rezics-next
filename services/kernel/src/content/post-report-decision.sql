-- Decisions about other versions of this Post must neither settle this report
-- nor obscure an applicable whole-Post or exact decision after a relay delay.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :target_id::uuid AS id, :revision_id::nullable(uuid) AS revision_id
)
SELECT decision_id, decider_account_id, revision_id,
       to_char(decided_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS decided_at
FROM (
  (SELECT d.decision_id, d.decider_account_id, d.revision_id, d.decided_at, d.security_revision
   FROM content.moderation_decision d JOIN input i ON d.route=i.route AND d.target_id=i.id
   WHERE d.target_kind='post' AND d.revision_id IS NULL
   ORDER BY d.security_revision DESC LIMIT 1)
  UNION ALL
  (SELECT d.decision_id, d.decider_account_id, d.revision_id, d.decided_at, d.security_revision
   FROM content.moderation_decision d JOIN input i ON d.route=i.route AND d.target_id=i.id
   WHERE d.target_kind='post' AND d.revision_id=i.revision_id
   ORDER BY d.security_revision DESC LIMIT 1)
) applicable
ORDER BY security_revision DESC LIMIT 1;
