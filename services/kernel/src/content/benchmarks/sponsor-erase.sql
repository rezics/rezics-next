-- Drain account links before deleting private daily totals. A settlement locks
-- the same call first, so after unlinking it can only update the operator day.
WITH authored AS MATERIALIZED (
  SELECT id FROM content.benchmark_sponsor_call WHERE account_id=:account ORDER BY id LIMIT :size::integer
), reviewed AS MATERIALIZED (
  SELECT id FROM content.benchmark_sponsor_call WHERE operator_id=:account AND NOT EXISTS (SELECT 1 FROM authored)
  ORDER BY id LIMIT :size::integer
), detached AS (
  UPDATE content.benchmark_sponsor_call c SET
    account_id=nullif(account_id,:account),
    version_id=CASE WHEN account_id=:account THEN NULL ELSE version_id END,
    entry_id=CASE WHEN account_id=:account THEN NULL ELSE entry_id END,
    operator_id=nullif(operator_id,:account)
  WHERE c.id IN (SELECT id FROM authored UNION ALL SELECT id FROM reviewed) RETURNING 1
), private_days AS (
  DELETE FROM content.benchmark_sponsor_day d
  WHERE d.scope_id=:account AND d.day IN (
    SELECT day FROM content.benchmark_sponsor_day
    WHERE scope_id=:account AND NOT EXISTS (SELECT 1 FROM authored) AND NOT EXISTS (SELECT 1 FROM reviewed)
    ORDER BY day LIMIT :size::integer
  ) RETURNING 1
)
SELECT ((SELECT count(*) FROM detached)+(SELECT count(*) FROM private_days))::integer AS removed;
