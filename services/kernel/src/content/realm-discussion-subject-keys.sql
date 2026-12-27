WITH RECURSIVE keys(value, ordinal) AS (
  (SELECT c.terminal_id, 1
   FROM content.realm_subject_candidate AS c
   WHERE c.route = :route::integer AND c.realm_id = :realm_id::uuid
     AND c.active AND c.kind = 'discussion' AND c.original_id = c.terminal_id
     AND c.discussion_type = :subject_type::text AND c.terminal_id >= :start_subject::uuid
   ORDER BY c.terminal_id LIMIT 1)
  UNION ALL
  SELECT step.value, keys.ordinal + 1
  FROM keys
  CROSS JOIN LATERAL (
    SELECT c.terminal_id AS value
    FROM content.realm_subject_candidate AS c
    WHERE c.route = :route::integer AND c.realm_id = :realm_id::uuid
      AND c.active AND c.kind = 'discussion' AND c.original_id = c.terminal_id
      AND c.discussion_type = :subject_type::text AND c.terminal_id > keys.value
    ORDER BY c.terminal_id LIMIT 1
  ) step
  WHERE keys.ordinal < :limit::integer
)
SELECT value::text AS value FROM keys ORDER BY ordinal;
