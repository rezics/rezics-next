-- Losing this lease after COMMIT only delays inspection. The native cursor and
-- provider dispositions, never the lease, decide what may be replayed.
WITH due AS MATERIALIZED (
  SELECT route, account_id FROM commerce.erasure_progress
  WHERE next_run <= statement_timestamp()
  ORDER BY next_run, route, account_id
  LIMIT 1 FOR UPDATE SKIP LOCKED
), claimed AS (
  UPDATE commerce.erasure_progress p
  SET next_run = statement_timestamp() + interval '30 seconds', dispatch_turn = dispatch_turn + 1
  FROM due d WHERE (p.route,p.account_id) = (d.route,d.account_id)
  RETURNING p.route,p.account_id,p.dispatch_turn
)
SELECT route, account_id AS "accountId", dispatch_turn::text AS turn
FROM claimed LIMIT 1;
