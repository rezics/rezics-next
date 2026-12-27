-- A growing list must not move the end of a visit. The single canonical row is read on page one only.
SELECT other_id FROM (
  (SELECT target_id AS other_id
   FROM content.discussion_link
   WHERE route = :route::integer AND realm_id = :realm_id::uuid AND source_id = :thread_id::uuid
     AND NOT duplicate
   ORDER BY target_id DESC LIMIT 1)
  UNION ALL
  (SELECT source_id AS other_id
   FROM content.discussion_link
   WHERE route = :route::integer AND realm_id = :realm_id::uuid AND target_id = :thread_id::uuid
   ORDER BY source_id DESC LIMIT 1)
) AS ends
ORDER BY other_id DESC LIMIT 1;
