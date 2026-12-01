-- Seek past a slot's entire historical range in both native source stores.
WITH RECURSIVE input AS NOT MATERIALIZED (
  SELECT :fetch_slots::integer AS fetch_slots
), keys (route, subject_id, slot_id, target, step) AS (
  SELECT -1, '00000000-0000-0000-0000-000000000000'::uuid,
    '00000000-0000-0000-0000-000000000000'::uuid, NULL::text, 0
  UNION ALL
  SELECT next_slot.route, next_slot.subject_id, next_slot.slot_id, next_slot.target, keys.step + 1
  FROM keys
  JOIN input ON keys.step < input.fetch_slots
  CROSS JOIN LATERAL (
    (
      SELECT f.route, f.subject_id, f.slot_id, f.body->'value'->>'content' AS target
      FROM semantic.fact f
      WHERE f.kind = 'statement' AND f.operation = 'assert'
        AND f.property = 'wdt:P155' AND f.body->'value'->>'type' = 'value'
        AND (f.route, f.subject_id, f.slot_id) > (keys.route, keys.subject_id, keys.slot_id)
      ORDER BY f.route, f.subject_id, f.slot_id LIMIT 1
    )
    UNION ALL
    (
      SELECT c.route, c.subject_id, c.slot_id, c.statement->'value'->>'content' AS target
      FROM semantic.candidate c
      WHERE c.property = 'wdt:P155' AND c.statement->'value'->>'type' = 'value'
        AND (c.route, c.subject_id, c.slot_id) > (keys.route, keys.subject_id, keys.slot_id)
      ORDER BY c.route, c.subject_id, c.slot_id LIMIT 1
    )
    ORDER BY route, subject_id, slot_id LIMIT 1
  ) next_slot
)
SELECT route, subject_id::text AS subject, slot_id::text AS slot, target
FROM keys WHERE step > 0 ORDER BY step;
