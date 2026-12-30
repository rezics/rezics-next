-- unbound: one indexed queue head. A failed send leaves the claim due again.
WITH head AS MATERIALIZED (
  SELECT route, account_id, token FROM access.main_erasure_dispatch
  WHERE next_attempt <= statement_timestamp()
  ORDER BY next_attempt, route, account_id LIMIT 1
), claimed AS (
  UPDATE access.main_erasure_dispatch d
  SET next_attempt = clock_timestamp() + interval '5 seconds', token = gen_random_uuid()
  FROM head h WHERE d.route=h.route AND d.account_id=h.account_id AND d.token=h.token
  RETURNING d.route, d.account_id, d.token
)
SELECT c.route, c.account_id AS "accountId", c.token, e.version, e.at::text AS at
FROM claimed c JOIN access.erasure e USING (route,account_id) LIMIT 1;
