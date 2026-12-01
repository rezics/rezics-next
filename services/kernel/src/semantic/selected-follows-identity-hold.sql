SELECT 1 AS held
FROM semantic.identity_epoch_job
WHERE follows_hold IS NOT NULL AND state IN ('preparing', 'pending', 'cancelling')
  AND follows_hold && :vertices::uuid[]
LIMIT 1;
