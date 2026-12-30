-- Only the original relay may create work. A replay cannot replace a cursor or reopen an acknowledgement.
INSERT INTO library.erasure_job(route, account_id, barrier_version, barrier_at, applicable, checkpoint)
SELECT e.route, e.account_id, e.version, e.at, :applicable::boolean, :checkpoint::jsonb
FROM access.erasure e
WHERE e.route=:route::integer AND e.account_id=:account_id::uuid AND e.version=1
  AND NOT EXISTS (SELECT 1 FROM access.erasure_acknowledgement a
    WHERE (a.route,a.account_id)=(e.route,e.account_id) AND a.participant='library')
ON CONFLICT DO NOTHING;
