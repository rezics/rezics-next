-- At most five parties can share one operation. A sixth is an invalid association.
SELECT i.account_id::text AS account_id
FROM access.erasure_late_item i
JOIN access.erasure e USING (route,account_id)
JOIN access.account a USING (route,account_id)
JOIN content.account_erasure_progress p USING (route,account_id)
JOIN content.erasure_fence f USING (route,account_id)
CROSS JOIN core.partition_coverage placement
WHERE i.participant='content' AND i.locator=:locator::text AND i.resolved_at IS NULL
  AND e.version=1 AND p.erased_at=e.at AND a.state='deleted' AND a.authn_fenced
  AND f.closed_at IS NOT NULL AND placement.singleton AND placement.ready
LIMIT 6;
