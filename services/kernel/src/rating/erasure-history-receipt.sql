-- The vote response also requires the Library import receiver to be gone.
-- Confirm the native codec coordinate and the original count of distinct owners.
SELECT r.history_roles AS owners
FROM core.receipt r
JOIN core.partition p ON p.partition_no=r.partition_no AND p.epoch=r.epoch
  AND p.write_state='active' AND p.position>=r.position
WHERE r.partition_no=:partition_no::integer AND r.principal_kind='account'
  AND r.principal_id=:principal_id::uuid AND r.command_kind=:command_kind::text
  AND r.idempotency_key=:storage_key::text AND r.history_kind_id=:kind_id::integer
  AND r.history_roles=:owner_count::integer
  AND (r.command_kind NOT IN ('rating.segment.page','rating.voter-realm.membership') OR (
    r.history_roles=1
    AND NOT EXISTS (
      -- A no-effect receipt can retain the position of an unrelated command.
      SELECT FROM editorial.write_basis w WHERE (w.partition_no,w.transaction_id)=(r.partition_no,r.transaction_id)
    )
    AND EXISTS (
      SELECT FROM access.erasure e JOIN access.account a USING(route,account_id)
      WHERE e.route=get_byte(uuid_send(r.principal_id),10)*256+get_byte(uuid_send(r.principal_id),11)
        AND e.account_id=r.principal_id AND (e.route >> 4)=r.partition_no
        AND e.version=1 AND a.state='deleted' AND a.authn_fenced
      FOR SHARE OF e,a
    )
  ))
LIMIT 1 FOR SHARE OF r,p;
