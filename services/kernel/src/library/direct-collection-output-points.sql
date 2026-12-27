-- A terminal alone cannot identify the selected key supporting a result.
SELECT k.original::text AS original
FROM unnest(:originals::uuid[], :terminals::uuid[]) k(original,terminal)
CROSS JOIN LATERAL (
  SELECT 1 FROM semantic.identity_public_output_original o
  WHERE (o.partition_no,o.capture_id,o.original)=(:partition_no::integer,:generation::uuid,k.original)
    AND o.terminal=k.terminal
  LIMIT 1
) support;
