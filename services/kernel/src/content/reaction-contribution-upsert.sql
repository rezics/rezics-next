-- Retain cleared slots. Only a newer assignment for that actor can change one.
WITH incoming AS MATERIALIZED (
  SELECT * FROM unnest(:actor_ids::uuid[], :kinds::text[], :epochs::integer[], :positions::bigint[])
  AS s(actor_id, kind, epoch, position)
  ORDER BY s.actor_id
)
INSERT INTO content.reaction_contribution AS stored
  (route, target_id, actor_account_id, kind, source_epoch, source_position, cleared_vote)
SELECT :route::integer, :target_id::uuid, s.actor_id, s.kind, s.epoch, s.position, s.kind IS NULL AND :is_vote::boolean
FROM incoming s
ORDER BY s.actor_id
ON CONFLICT (route, target_id, actor_account_id, is_vote) DO UPDATE
SET kind = EXCLUDED.kind, cleared_vote = EXCLUDED.cleared_vote, source_epoch = EXCLUDED.source_epoch, source_position = EXCLUDED.source_position
WHERE (stored.source_epoch, stored.source_position) < (EXCLUDED.source_epoch, EXCLUDED.source_position)
RETURNING WITH (OLD AS previous, NEW AS current)
  current.actor_account_id AS actor_id, previous.kind AS previous_kind;
