-- A stale destination or a missing routing generation cannot certify an empty receipt lookup.
SELECT true AS available
FROM core.partition p CROSS JOIN core.history_family_domain d
WHERE p.partition_no=:partition_no::integer AND p.write_state='active' AND p.moved_to IS NULL AND d.singleton
LIMIT 1 FOR SHARE OF p,d;
