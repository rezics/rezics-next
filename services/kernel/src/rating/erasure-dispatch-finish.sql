WITH retired AS (
  DELETE FROM rating.erasure_dispatch
  WHERE route=:route::integer AND voter_id=:voter_id::uuid
    AND dispatch_id=:dispatch_id::uuid AND turn=:turn::text::bigint AND phase='finishing'
    AND population_index=cardinality(populations)-1 AND delivery IS NULL
  RETURNING true AS complete
)
SELECT complete FROM retired LIMIT 1;
