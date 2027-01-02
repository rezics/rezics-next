-- unbound: one projected tombstone, its accepted revision and one open-item seek.
SELECT d.revision
FROM access.main_erasure_dispatch d JOIN access.erasure e USING (route, account_id)
JOIN access.auth_erasure_obligation o USING (route, account_id, version, at)
JOIN access.main_lifecycle_delivery p ON (p.partition_no,p.obligation_ordinal)=(o.partition_no,o.ordinal)
WHERE d.route=:route::integer AND d.account_id=:account_id::uuid AND e.version=1
  AND d.accepted_revision=d.revision AND d.next_attempt IS NULL
  AND NOT EXISTS (SELECT FROM access.erasure_late_item l
                  WHERE l.route=d.route AND l.account_id=d.account_id AND l.resolved_at IS NULL)
LIMIT 1;
