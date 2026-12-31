-- One locked source page. Probe every retained HMAC and raw key before
-- filtering by receipt state. A second match defeats the observation.
WITH found AS MATERIALIZED (
  SELECT k.ordinal,k.locator,r.idempotency_key,r.transaction_id,r.history_roles,
         r.payload_state,r.history_kind_id,r.response='null'::jsonb AS cleared,p.epoch
  FROM jsonb_to_recordset(:keys::jsonb) AS k(ordinal integer,storage_key text,locator text)
  JOIN core.receipt r ON r.partition_no=:partition_no::integer AND r.principal_kind='account'
    AND r.principal_id=:account_id::uuid AND r.command_kind=:command_kind::text
    AND r.idempotency_key=k.storage_key
  JOIN core.partition p ON p.partition_no=r.partition_no AND p.write_state='active' AND p.moved_to IS NULL
  JOIN access.account a ON a.route=:route::integer AND a.account_id=r.principal_id
    AND a.state='active' AND NOT a.authn_fenced
  FOR SHARE OF p,a
), candidates AS (
  SELECT f.*,count(*) OVER (PARTITION BY ordinal) AS copies FROM found f
), retired AS MATERIALIZED (
  SELECT ordinal,decode(locator,'hex') AS locator,idempotency_key,transaction_id,history_roles,epoch
  FROM candidates c
  WHERE copies=1 AND locator IS NOT NULL AND payload_state='minimized' AND cleared
    AND history_kind_id=:kind_id::integer AND history_roles BETWEEN 1 AND 3
    AND NOT EXISTS (
      SELECT FROM core.agent_identity_history_copy i WHERE i.partition_no=:partition_no::integer
        AND i.artifact_type='command-receipt/v1' AND i.locator=decode(c.locator,'hex')
    )
)
-- Retain every role, including those with no proof. The digest covers the
-- complete association. The fourth role is an overflow witness.
SELECT r.ordinal,r.idempotency_key,r.transaction_id,r.history_roles,
       l.account_route,l.account_id,l.roles,l.minimizer_version,l.state,l.proof_barrier,
       prior.barrier_version,prior.barrier_at,prior.role_digest
FROM retired r
CROSS JOIN LATERAL (
  SELECT account_route,account_id,roles,minimizer_version,state,proof_barrier
  FROM core.history_locator
  WHERE partition_no=:partition_no::integer AND artifact_type='command-receipt/v1' AND locator=r.locator
  ORDER BY account_route,account_id LIMIT 4 FOR SHARE
) l
-- The source is already locked. A present receipt's minimizer locks the
-- receipt first and then reads that source. Count such receipts above, but
-- only lock the exact retired one, after reading its locked role scope.
JOIN core.receipt held ON held.partition_no=:partition_no::integer AND held.principal_kind='account'
  AND held.principal_id=:account_id::uuid AND held.command_kind=:command_kind::text
  AND held.idempotency_key=r.idempotency_key AND held.transaction_id=r.transaction_id
  AND held.history_kind_id=:kind_id::integer AND held.history_roles=r.history_roles
  AND held.payload_state='minimized' AND held.response='null'::jsonb
LEFT JOIN LATERAL (
  SELECT h.barrier_version,h.barrier_at,h.role_digest
  FROM core.history_receiving_proof h
  JOIN core.history_seal s USING(partition_no,account_route,account_id)
  JOIN access.erasure e ON e.route=h.account_route AND e.account_id=h.account_id
    AND e.version=h.barrier_version AND e.at::text=h.barrier_at
  WHERE h.partition_no=:partition_no::integer AND h.account_route=l.account_route AND h.account_id=l.account_id
    AND h.artifact_type='command-receipt/v1' AND h.locator=r.locator AND h.partition_epoch=r.epoch
    AND s.phase IN ('sealed','complete') AND s.barrier_id=h.account_id
  LIMIT 1 FOR SHARE OF h,s,e
) prior ON true
LIMIT 401 FOR SHARE OF held;
