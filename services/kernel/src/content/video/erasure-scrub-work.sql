-- Two erasures may share a decision. Acquire the selected rows in ID order
-- and preserve any unrelated party that is still responsible for the action.
WITH selected AS MATERIALIZED (
  SELECT id FROM content.video_work_decision
  WHERE id=ANY(:ids::uuid[]) AND (actor_id=:account::uuid OR principal_id=:account)
  ORDER BY id FOR UPDATE
)
UPDATE content.video_work_decision d
SET actor_id=nullif(d.actor_id,:account),principal_id=nullif(d.principal_id,:account),details='{}'::jsonb
FROM selected s WHERE d.id=s.id
RETURNING d.id,d.subject_id;
