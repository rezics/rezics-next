SELECT operation_id::text AS "operationId",account_id::text AS "accountId",results_expire_at::text AS "expiresAt"
FROM library.bulk_operation
WHERE route=:route::integer AND NOT awaiting_history AND results_expire_at<=:cutoff::timestamptz
  AND (results_expire_at,operation_id) >= (
    COALESCE(:after_at::nullable(timestamptz),'-infinity'::timestamptz),
    COALESCE(:after_id::nullable(uuid),'00000000-0000-0000-0000-000000000000'::uuid)
  )
  AND (:resume::boolean OR operation_id IS DISTINCT FROM :after_id::nullable(uuid))
ORDER BY results_expire_at,operation_id LIMIT 1;
