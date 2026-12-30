-- One owner and target lookup per requested key. No scan of other Favorites for the same reader.
SELECT entry.favorite_id AS id, entry.target_family AS family, entry.target_id AS "targetId", entry.audience
FROM unnest(:families::text[], :target_ids::uuid[]) AS requested(family, id)
CROSS JOIN LATERAL (
  SELECT favorite_id, target_family, target_id, audience FROM content.favorite
  WHERE deleted_at IS NULL AND route = :route::integer AND account_id = :account_id::uuid
    AND target_family = requested.family AND target_id = requested.id
  LIMIT 1
) AS entry;
