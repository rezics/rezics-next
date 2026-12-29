-- Stop before the general receiving probes if there is a second account or independent identity custody.
SELECT l.account_route,l.account_id,l.roles,l.minimizer_version,l.state,l.proof_barrier
FROM core.history_locator l
WHERE l.partition_no=:partition_no::integer AND l.artifact_type=:artifact_type::text AND l.locator=:locator::bytea
  AND NOT EXISTS (
    SELECT 1 FROM core.agent_identity_history_copy c
    WHERE c.partition_no=:partition_no::integer AND c.artifact_type=:artifact_type::text AND c.locator=:locator::bytea
  )
ORDER BY l.account_route,l.account_id LIMIT 2 FOR UPDATE OF l;
