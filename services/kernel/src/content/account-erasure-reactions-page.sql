SELECT target_id, target_kind, target_route, is_vote
FROM content.reaction
WHERE route = :route::integer AND actor_account_id = :actor_id::uuid
  -- A prior page deletes the keys it consumes. Include its last target
  -- again in case that target's second slot fell across the page boundary.
  AND target_id >= :after::uuid
ORDER BY target_id, is_vote
LIMIT 50;
