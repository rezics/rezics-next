SELECT 1 AS held
FROM (
  SELECT head, digest
  FROM semantic.definition_activation
  WHERE route = 0
  ORDER BY head DESC
  LIMIT 1
) active
WHERE active.head = :expected_head::integer AND active.digest <> :next_digest::text
  AND EXISTS (
    SELECT 1 FROM semantic.identity_epoch_job
    WHERE follows_hold IS NOT NULL AND state IN ('preparing', 'pending', 'cancelling')
  );
