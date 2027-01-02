-- Probe only the released generation. Seek across aliases that have no routed Follows slot
-- in either native store. The extra member proves whether a directory page ended.
WITH members AS MATERIALIZED (
  SELECT original, get_byte(uuid_send(original),10)*256 + get_byte(uuid_send(original),11) AS route
  FROM semantic.identity_epoch_original
  WHERE partition_no = :home::integer AND generation = :generation::uuid AND terminal = :terminal::uuid
    AND present AND original > :after::uuid
  ORDER BY original LIMIT :page_size::integer
)
SELECT members.original::text AS original, (f.present OR c.present) IS TRUE AS linked
FROM members
LEFT JOIN LATERAL (
    SELECT true AS present FROM semantic.fact f
    WHERE f.route = members.route AND f.subject_id = members.original
      AND f.kind = 'statement' AND f.operation = 'assert'
      AND f.property = 'wdt:P155' AND f.body->'value'->>'type' = 'value'
    LIMIT 1 OFFSET 0
) f ON true
LEFT JOIN LATERAL (
    SELECT true AS present FROM semantic.candidate c
    WHERE c.route = members.route AND c.subject_id = members.original
      AND c.property = 'wdt:P155' AND c.statement->'value'->>'type' = 'value'
    LIMIT 1 OFFSET 0
) c ON true ORDER BY members.original;
