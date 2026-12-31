-- Seek only current Global selections. Equivalent spellings and multiple selected
-- statements on one original share a single step.
WITH RECURSIVE input AS NOT MATERIALIZED (
  SELECT :isbn::text AS isbn, :key_limit::integer AS key_limit
), keys (route, subject_id, step) AS (
  SELECT -1, '00000000-0000-0000-0000-000000000000'::uuid, 0
  UNION ALL
  SELECT next_key.route, next_key.subject_id, keys.step + 1
  FROM keys
  JOIN input ON keys.step < input.key_limit
  CROSS JOIN LATERAL (
    SELECT s.route, s.subject_id
    FROM semantic.search_selected s
    WHERE s.active AND s.property = 'schema:isbn'
      AND s.body->'value'->>'type' = 'value'
      AND replace(s.body->'value'->>'content', '-', '') ~ '^97[89][0-9]{10}$'
      AND replace(s.body->'value'->>'content', '-', '') = input.isbn
      AND (s.route, s.subject_id) > (keys.route, keys.subject_id)
    ORDER BY s.route, s.subject_id LIMIT 1
  ) AS next_key
)
-- One null key proves an empty selection. No rows means a cold fold could
-- still add a match anywhere in this ISBN range.
SELECT candidate_key.route, candidate_key.subject_id::text AS id, head.release
FROM (SELECT 1) anchor
LEFT JOIN keys AS candidate_key ON candidate_key.step > 0
LEFT JOIN LATERAL (
  SELECT revision.release
  FROM semantic.revision revision
  WHERE (revision.route, revision.subject_id) = (candidate_key.route, candidate_key.subject_id)
  ORDER BY revision.revision DESC LIMIT 1
) AS head ON true
WHERE NOT EXISTS (SELECT 1 FROM semantic.search_selection_state WHERE NOT ready)
ORDER BY candidate_key.route, candidate_key.subject_id;
