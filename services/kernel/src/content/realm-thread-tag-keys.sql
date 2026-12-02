WITH RECURSIVE input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :realm_id::uuid AS realm_id,
         :after_tag::uuid AS after_tag, :limit::integer AS max_tags
), keys(tag, ordinal) AS (
  (SELECT candidate.terminal_id, 1
   FROM content.realm_subject_candidate AS candidate
   CROSS JOIN input
   WHERE candidate.route = input.route AND candidate.realm_id = input.realm_id
     AND candidate.active AND candidate.kind = 'discussion' AND candidate.public_concept
     AND candidate.original_id = candidate.terminal_id AND candidate.terminal_id > input.after_tag
   ORDER BY candidate.terminal_id LIMIT 1)
  UNION ALL
  SELECT step.tag, keys.ordinal + 1
  FROM keys
  JOIN input ON keys.ordinal < input.max_tags
  CROSS JOIN LATERAL (
    SELECT candidate.terminal_id AS tag
    FROM content.realm_subject_candidate AS candidate
    WHERE candidate.route = input.route AND candidate.realm_id = input.realm_id
      AND candidate.active AND candidate.kind = 'discussion' AND candidate.public_concept
      AND candidate.original_id = candidate.terminal_id AND candidate.terminal_id > keys.tag
    ORDER BY candidate.terminal_id LIMIT 1
  ) step
)
SELECT tag::text AS tag FROM keys ORDER BY ordinal;
