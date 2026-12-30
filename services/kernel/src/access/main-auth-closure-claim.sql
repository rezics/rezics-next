-- unbound: lock one due head before consulting its unique native obligation.
-- Commit the delay first, including when the other store has no evidence yet.
WITH head AS MATERIALIZED (
  SELECT route, account_id, token FROM access.main_auth_closure_retry
  WHERE next_attempt <= statement_timestamp()
  ORDER BY next_attempt, route, account_id LIMIT 1
), claimed AS (
  UPDATE access.main_auth_closure_retry q
  SET next_attempt = clock_timestamp() + interval '5 seconds', token = gen_random_uuid()
  FROM head h WHERE q.route=h.route AND q.account_id=h.account_id AND q.token=h.token
  RETURNING q.route, q.account_id, q.token
)
SELECT c.route, c.account_id AS "accountId", c.token, s.initialized, o.version, o.at::text AS at,
       o.receipt_id AS "receiptId", o.minimum_authn_epoch::text AS "minimumAuthnEpoch"
FROM claimed c JOIN access.auth_erasure_obligation o USING (route, account_id)
JOIN access.auth_erasure_source s USING (partition_no)
LIMIT 1;
