SELECT position::text AS position, subject_id AS "subjectId"
FROM library.members_preparation_result r
WHERE route = :route::integer AND owner_account_id = :owner_account_id::uuid
  AND collection_id = :collection_id::uuid AND episode_id = :episode_id::uuid
  AND position > :after::bigint
ORDER BY r.position
LIMIT :limit::integer;
