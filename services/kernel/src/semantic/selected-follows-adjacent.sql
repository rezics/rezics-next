-- The partial indexes seek past the entire history of the previous target slot.
SELECT id::text AS slot, target FROM (
(
  SELECT f.slot_id AS id, f.body->'value'->>'content' AS target
  FROM semantic.fact f
  WHERE f.route = :route::integer AND f.subject_id = :subject_id::uuid
    AND f.kind = 'statement' AND f.operation = 'assert'
    AND f.property = 'wdt:P155' AND f.body->'value'->>'type' = 'value'
    AND f.slot_id > :after::uuid
  ORDER BY f.slot_id LIMIT 1
)
UNION ALL
(
  SELECT c.slot_id AS id, c.statement->'value'->>'content' AS target
  FROM semantic.candidate c
  WHERE c.route = :route::integer AND c.subject_id = :subject_id::uuid
    AND c.property = 'wdt:P155' AND c.statement->'value'->>'type' = 'value'
    AND c.slot_id > :after::uuid
  ORDER BY c.slot_id LIMIT 1
)
) adjacent ORDER BY id LIMIT 1;
