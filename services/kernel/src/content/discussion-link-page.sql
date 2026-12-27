-- Show the one canonical destination first. Bound each orientation before merging.
SELECT link_id, other_id, duplicate, outgoing
FROM (
  (SELECT link_id, target_id AS other_id, duplicate, true AS outgoing
   FROM content.discussion_link
   WHERE route = :route::integer AND realm_id = :realm_id::uuid AND source_id = :thread_id::uuid
     AND duplicate AND :first::boolean
   LIMIT 1)
  UNION ALL
  (SELECT link_id, target_id AS other_id, duplicate, true AS outgoing
   FROM content.discussion_link
   WHERE route = :route::integer AND realm_id = :realm_id::uuid AND source_id = :thread_id::uuid
     AND NOT duplicate AND target_id > :after_id::uuid AND target_id <= :through_id::uuid
   ORDER BY target_id LIMIT :size::integer)
  UNION ALL
  (SELECT link_id, source_id AS other_id, duplicate, false AS outgoing
   FROM content.discussion_link
   WHERE route = :route::integer AND realm_id = :realm_id::uuid AND target_id = :thread_id::uuid
     AND source_id > :after_id::uuid AND source_id <= :through_id::uuid
   ORDER BY source_id LIMIT :size::integer)
) AS edges
ORDER BY (duplicate AND outgoing) DESC, other_id
LIMIT :size::integer;
