-- One ordinary Post reader, after its buyer-home checkout has been released.
-- The uncorrelated clock subquery gives this preparation one deadline sample.
SELECT c.account_id::text AS "accountId", c.complete, i.kind, i.group_id::text AS id,
       (SELECT clock_timestamp()::text) AS "databaseAt"
FROM (
  SELECT account_id, route, complete FROM access.membership_inverse_coverage
  WHERE route = :route::integer AND account_id = :account_id::uuid LIMIT 1
) c
LEFT JOIN LATERAL (
  SELECT membership.kind, membership.group_id
  FROM (VALUES ('organization'), ('realm')) AS k(kind)
  CROSS JOIN LATERAL (
    SELECT kind, group_id FROM access.membership_inverse
    WHERE route = c.route AND account_id = c.account_id AND kind = k.kind
    ORDER BY group_id
    OFFSET 0
  ) membership
) i ON true;
