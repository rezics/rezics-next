WITH RECURSIVE keys(tag, ordinal) AS (
  (SELECT terminal_id, 1
   FROM content.realm_subject_candidate
   WHERE route = :route::integer AND realm_id = :realm_id::uuid
     AND active AND kind = 'discussion' AND public_concept AND original_id = terminal_id
     AND terminal_id > :after_tag::uuid
   ORDER BY terminal_id LIMIT 1)
  UNION ALL
  SELECT step.tag, keys.ordinal + 1
  FROM keys
  CROSS JOIN LATERAL (
    SELECT terminal_id AS tag
    FROM content.realm_subject_candidate
    WHERE route = :route::integer AND realm_id = :realm_id::uuid
      AND active AND kind = 'discussion' AND public_concept AND original_id = terminal_id
      AND terminal_id > keys.tag
    ORDER BY terminal_id LIMIT 1
  ) step
  WHERE keys.ordinal < :limit::integer
)
SELECT tag::text AS tag FROM keys ORDER BY ordinal;
