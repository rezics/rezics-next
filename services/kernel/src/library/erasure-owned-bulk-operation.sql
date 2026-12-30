-- Scan headers separately, including zero-target previews. A single unreconciled
-- child keeps its own parent without hiding eligible operations behind it.
WITH page AS MATERIALIZED (
  SELECT operation_id FROM library.bulk_operation
  WHERE route=:route::integer AND account_id=:account_id::uuid AND operation_id>:after_operation::uuid
  ORDER BY operation_id LIMIT 100 FOR UPDATE
), removed AS (
  DELETE FROM library.bulk_operation o USING page p
  WHERE o.route=:route::integer AND o.account_id=:account_id::uuid AND o.operation_id=p.operation_id
    AND NOT EXISTS (SELECT 1 FROM library.bulk_target t WHERE t.route=o.route AND t.operation_id=o.operation_id)
  RETURNING o.operation_id
)
SELECT p.operation_id::text AS "operationId",r.operation_id IS NOT NULL AS removed
FROM page p LEFT JOIN removed r USING (operation_id)
ORDER BY p.operation_id;
