-- unbound: one local tombstone, its Access receipt and the first unresolved native page.
SELECT n.native_complete_at IS NOT NULL AND n.phase=n.phase_count
  AND n.phase_count=:phase_count::integer AND n.account_phase=:account_phase::integer
  AND NOT EXISTS (SELECT 1 FROM access.erasure_native_blocked b WHERE b.progress_id=n.progress_id) AS complete
FROM access.erasure e JOIN access.erasure_native_progress n USING (route, account_id, version)
JOIN access.auth_erasure_obligation o USING (route, account_id, version, at)
JOIN access.erasure_acknowledgement a USING (route, account_id)
WHERE e.route=:route::integer AND e.account_id=:account_id::uuid
  AND e.version=:version::integer AND e.at=:at::text::timestamptz
  AND o.receipt_id=:receipt_id::uuid AND o.minimum_authn_epoch=:floor::bigint
  AND a.participant='access' AND a.outcome='erased' AND a.retained='[]'::jsonb
LIMIT 1;
