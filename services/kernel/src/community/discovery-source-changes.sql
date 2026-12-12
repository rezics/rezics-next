-- The output is decimal text. Seek and order by the same native bigint key.
SELECT c.realm_epoch::text, c.generation::text, c.previous_generation::text, c.transaction_id, c.value
FROM community.realm_discovery_change AS c
WHERE c.route = :route::integer AND c.realm_id = :realm_id::uuid
  AND c.generation > :after_generation::bigint
ORDER BY c.generation ASC LIMIT :limit::integer;
