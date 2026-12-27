WITH page AS MATERIALIZED (
  SELECT id, label, meaning
  FROM rating.question
  WHERE personal AND owner_id = :owner_id::uuid
    AND id > :after_id::uuid AND id BETWEEN :first_id::uuid AND :last_id::uuid
  ORDER BY id
  LIMIT 21
)
SELECT q.id, q.label, q.meaning, answer.units, answer.revision
FROM page q
LEFT JOIN LATERAL (
  SELECT units, revision
  FROM rating.vote
  WHERE route = :route::integer AND voter_id = :owner_id::uuid AND personal
    AND question_id = q.id AND target_id = :target_id::uuid
  LIMIT 1
) answer ON true
ORDER BY q.id;
