(
  SELECT f.body->'value'->>'content' AS target
  FROM semantic.fact f
  WHERE f.route = :route::integer AND f.subject_id = :subject_id::uuid AND f.slot_id = :slot::uuid
    AND f.kind = 'statement' AND f.operation = 'assert'
    AND f.property = 'wdt:P155' AND f.body->'value'->>'type' = 'value'
  LIMIT 1
)
UNION ALL
(
  SELECT c.statement->'value'->>'content' AS target
  FROM semantic.candidate c
  WHERE c.route = :route::integer AND c.subject_id = :subject_id::uuid AND c.slot_id = :slot::uuid
    AND c.property = 'wdt:P155' AND c.statement->'value'->>'type' = 'value'
  LIMIT 1
)
LIMIT 1;
