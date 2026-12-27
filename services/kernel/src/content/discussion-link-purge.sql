-- Deleted prefixes are the durable frontier. Neither orientation needs a full scan.
WITH incident AS MATERIALIZED (
  (SELECT source_id, target_id, link_id FROM content.discussion_link
   WHERE route = :route::integer AND realm_id = :realm_id::uuid AND source_id = :thread_id::uuid
   ORDER BY target_id LIMIT :size::integer)
  UNION ALL
  (SELECT source_id, target_id, link_id FROM content.discussion_link
   WHERE route = :route::integer AND realm_id = :realm_id::uuid AND target_id = :thread_id::uuid
   ORDER BY source_id LIMIT :size::integer)
  ORDER BY source_id, target_id LIMIT :size::integer
)
DELETE FROM content.discussion_link AS edge
USING incident
WHERE edge.route = :route::integer AND edge.realm_id = :realm_id::uuid
  AND edge.source_id = incident.source_id AND edge.target_id = incident.target_id
  AND edge.link_id = incident.link_id;
