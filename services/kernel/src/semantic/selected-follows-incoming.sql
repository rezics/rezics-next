-- Bounded adjacent hold hints. They are never evidence of an absent path.
(
  SELECT subject_id::text AS subject, slot_id::text AS slot FROM semantic.fact
  WHERE kind = 'statement' AND operation = 'assert' AND property = 'wdt:P155'
    AND body->'value'->>'type' = 'value' AND body->'value'->>'content' = :target::text
  ORDER BY subject_id, slot_id LIMIT 4
)
UNION ALL
(
  SELECT subject_id::text AS subject, slot_id::text AS slot FROM semantic.candidate
  WHERE property = 'wdt:P155' AND statement->'value'->>'type' = 'value'
    AND statement->'value'->>'content' = :target::text
  ORDER BY subject_id, slot_id LIMIT 4
);
