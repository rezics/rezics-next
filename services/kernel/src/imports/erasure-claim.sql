-- A lease only controls scheduling. A stale proof or unavailable home cannot
-- monopolize the first due key. Re-issuance installs a new proof and wake.
WITH due AS MATERIALIZED (
  SELECT account_route,account_id FROM core.history_family_coverage
  WHERE family = 'imports' AND phase = 'complete' AND next_run <= statement_timestamp()
  ORDER BY next_run,account_route,account_id
  LIMIT 1 FOR UPDATE SKIP LOCKED
), claimed AS (
  UPDATE core.history_family_coverage p SET next_run = statement_timestamp() + interval '30 seconds'
  FROM due d
  WHERE p.family = 'imports' AND p.phase = 'complete'
    AND (p.account_route,p.account_id) = (d.account_route,d.account_id)
  RETURNING p.account_route,p.account_id,p.barrier_version,p.barrier_at,p.proof_id,p.next_run
)
SELECT account_route AS "accountRoute",account_id AS "accountId",barrier_version AS version,
       barrier_at AS at,proof_id AS "proofId",next_run::text AS lease
FROM claimed LIMIT 1;
