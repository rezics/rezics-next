-- Keep the revision, time, priority and unrelated contributors' decisions.
-- A pending invitation cannot outlive the assignee who made it.
UPDATE content.report_triage
SET actor_id=nullif(actor_id,:account_id::uuid),
    actor_erased=actor_erased OR actor_id IS NOT DISTINCT FROM :account_id::uuid,
    note=CASE WHEN actor_id=:account_id::uuid THEN NULL ELSE note END,
    assignee_id=nullif(assignee_id,:account_id::uuid),
    offered_to=CASE WHEN assignee_id=:account_id::uuid THEN NULL ELSE nullif(offered_to,:account_id::uuid) END
WHERE route=:route::integer AND report_id=:report_id::uuid AND revision=:revision::integer
  AND :account_id::uuid IN (actor_id,assignee_id,offered_to)
  AND (assignee_id IS DISTINCT FROM :account_id::uuid OR offered_to IS NULL OR offered_to=:peer::nullable(uuid))
RETURNING report_id;
