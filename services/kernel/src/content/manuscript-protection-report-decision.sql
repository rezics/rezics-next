-- A late report projection may follow several unrelated revision decisions.
-- Seek the newest applicable whole-document and exact decision independently.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :target_id::uuid AS id, :revision_id::uuid AS revision_id
)
SELECT decision_id,decider_account_id,manuscript_revision_id AS revision_id,
       to_char(decided_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS decided_at
FROM (
  (SELECT d.decision_id,d.decider_account_id,d.manuscript_revision_id,d.decided_at,d.security_revision
   FROM content.moderation_decision d JOIN input i ON d.route=i.route AND d.target_id=i.id
   WHERE d.target_kind='manuscript' AND d.prior_visibility IS NOT NULL
   ORDER BY d.security_revision DESC LIMIT 1)
  UNION ALL
  (SELECT d.decision_id,d.decider_account_id,d.manuscript_revision_id,d.decided_at,d.security_revision
   FROM content.moderation_decision d JOIN input i ON d.route=i.route AND d.target_id=i.id
   WHERE d.target_kind='manuscript' AND d.manuscript_revision_id=i.revision_id
   ORDER BY d.security_revision DESC LIMIT 1)
) applicable
ORDER BY security_revision DESC LIMIT 1;
