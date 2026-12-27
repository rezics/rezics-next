-- The caller brackets this immutable range with two complete selected-output observations.
-- The capture ID is the retained generation. The seek key precedes original restoration.
SELECT o.terminal::text AS terminal, o.original::text AS original
FROM semantic.identity_public_output_original o
WHERE (o.partition_no,o.capture_id)=(:partition_no::integer,:generation::uuid)
  AND (o.terminal,o.original) > (:terminal::uuid,:original::uuid)
ORDER BY o.terminal,o.original
LIMIT :limit::integer;
