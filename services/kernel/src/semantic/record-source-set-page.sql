-- One immutable first revision can own this exact key. Later references
-- keep their ordinary ordered inverse index, including references to v1.
WITH input AS NOT MATERIALIZED (
  SELECT :key::text AS key, :partition::integer AS home, :after::uuid AS cursor_id, :limit::integer AS size
),
addresses AS (
  (SELECT m.transaction_id FROM semantic.record_source_set_member m CROSS JOIN input
    WHERE m.partition_no=input.home AND m.source_hash=sha256(convert_to(input.key,'UTF8'))
      AND m.source_key=input.key AND m.transaction_id>input.cursor_id
    ORDER BY m.transaction_id LIMIT (SELECT size FROM input))
  UNION ALL
  SELECT r.recorded_transaction_id
  FROM semantic.revision r CROSS JOIN input
  JOIN semantic.record_source_set first
    ON first.partition_no=input.home AND first.transaction_id=r.recorded_transaction_id
  WHERE :revision::integer=1 AND r.route=:route::integer AND r.subject_id=:subject::uuid
    AND r.revision=1 AND r.kind='create' AND r.recorded_transaction_id>input.cursor_id
    AND EXISTS (SELECT FROM unnest(first.initial_sources) u WHERE u.source_key=input.key)
)
SELECT s.transaction_id::text AS transaction_id,s.revision::double precision AS revision,
 s.digest,s.members::double precision AS members
FROM addresses a JOIN semantic.record_source_set s
 ON s.partition_no=(SELECT home FROM input) AND s.transaction_id=a.transaction_id AND s.sealed
WHERE EXISTS(SELECT 1 FROM core.partition p WHERE p.partition_no=s.partition_no AND p.write_state='active')
ORDER BY a.transaction_id LIMIT (SELECT size FROM input);
