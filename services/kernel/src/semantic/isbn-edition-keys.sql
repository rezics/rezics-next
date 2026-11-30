-- Seek once per distinct original. Repeated proposals and obsolete assertions
-- on the same original do not spend another key in the lookup window.
WITH RECURSIVE input AS NOT MATERIALIZED (
  SELECT :isbn::text AS isbn, :key_limit::integer AS key_limit
), keys (route, subject_id, step) AS (
  SELECT -1, '00000000-0000-0000-0000-000000000000'::uuid, 0
  UNION ALL
  SELECT next_key.route, next_key.subject_id, keys.step + 1
  FROM keys
  JOIN input ON keys.step < input.key_limit
  CROSS JOIN LATERAL (
    (
      SELECT fact.route, fact.subject_id
      FROM semantic.fact fact
      WHERE fact.kind = 'statement' AND fact.operation = 'assert' AND fact.property = 'schema:isbn'
        AND fact.body->'value'->>'type' = 'value'
        AND replace(fact.body->'value'->>'content', '-', '') ~ '^97[89][0-9]{10}$'
        AND replace(fact.body->'value'->>'content', '-', '') = input.isbn
        AND (fact.route, fact.subject_id) > (keys.route, keys.subject_id)
      ORDER BY fact.route, fact.subject_id LIMIT 1
    )
    UNION ALL
    (
      SELECT candidate.route, candidate.subject_id
      FROM semantic.candidate candidate
      WHERE candidate.property = 'schema:isbn' AND candidate.statement->'value'->>'type' = 'value'
        AND replace(candidate.statement->'value'->>'content', '-', '') ~ '^97[89][0-9]{10}$'
        AND replace(candidate.statement->'value'->>'content', '-', '') = input.isbn
        AND (candidate.route, candidate.subject_id) > (keys.route, keys.subject_id)
      ORDER BY candidate.route, candidate.subject_id LIMIT 1
    )
    ORDER BY route, subject_id LIMIT 1
  ) AS next_key
)
SELECT candidate_key.route, candidate_key.subject_id::text AS id, head.release
FROM keys AS candidate_key
LEFT JOIN LATERAL (
  SELECT revision.release
  FROM semantic.revision revision
  WHERE (revision.route, revision.subject_id) = (candidate_key.route, candidate_key.subject_id)
  ORDER BY revision.revision DESC LIMIT 1
) AS head ON true
WHERE candidate_key.step > 0
ORDER BY candidate_key.route, candidate_key.subject_id;
