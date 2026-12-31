-- unbound: two exact Global grants for one already locked account.
-- Observe expiry only after both row locks, including after waiting for a revocation.
WITH locked AS MATERIALIZED (
    SELECT action, valid FROM access.resource_grant
    WHERE route = 0 AND resource_id = :resource_id::uuid
      AND subject_kind = 'identity' AND subject_role = '' AND subject_id = :account_id::uuid
      AND action IN ('gate:economy', 'gate:platform_agent') AND valid @> statement_timestamp()
    ORDER BY action FOR SHARE
), intervals AS MATERIALIZED (
    SELECT count(DISTINCT action) AS actions, range_intersect_agg(valid) AS common FROM locked
)
SELECT true AS allowed
FROM intervals, access.account a
WHERE actions = 2 AND common @> clock_timestamp()
  AND a.route = :route::integer AND a.account_id = :account_id::uuid
  AND a.kind = 'actor' AND a.state = 'active' AND NOT a.authn_fenced AND a.operator_account_id IS NULL
  AND a.minimum_authn_epoch = :authn_epoch::bigint
LIMIT 1;
