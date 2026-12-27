WITH page AS MATERIALIZED (
  SELECT id FROM rating.question
  WHERE personal AND owner_id = :owner_id::uuid
  ORDER BY id LIMIT 100 FOR UPDATE
)
DELETE FROM rating.question q USING page p
WHERE q.id = p.id AND q.owner_id = :owner_id::uuid AND q.personal
RETURNING q.id;
