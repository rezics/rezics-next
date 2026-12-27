WITH RECURSIVE keys(value, ordinal) AS (
  (SELECT c.discussion_type, 1
   FROM content.realm_subject_candidate AS c
   WHERE c.route = :route::integer AND c.realm_id = :realm_id::uuid
     AND c.active AND c.kind = 'discussion' AND c.original_id = c.terminal_id
     AND c.discussion_type >= :start_type::text
   ORDER BY c.discussion_type LIMIT 1)
  UNION ALL
  SELECT step.value, keys.ordinal + 1
  FROM keys
  CROSS JOIN LATERAL (
    SELECT c.discussion_type AS value
    FROM content.realm_subject_candidate AS c
    WHERE c.route = :route::integer AND c.realm_id = :realm_id::uuid
      AND c.active AND c.kind = 'discussion' AND c.original_id = c.terminal_id
      AND c.discussion_type > keys.value
    ORDER BY c.discussion_type LIMIT 1
  ) step
  WHERE keys.ordinal < :limit::integer
)
SELECT value::text AS value FROM keys ORDER BY ordinal;
