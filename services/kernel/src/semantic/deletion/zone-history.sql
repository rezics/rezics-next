-- The only issuer is the deferred owner-removal trigger. The proof carries
-- a native job and a record key. It has no name, account, Zone ID or payload.
SELECT r.partition_no AS "originalHome",r.epoch AS "originalEpoch",
       r.owner_transaction::text AS "ownerTransactionId",
       r.owner_revision::text AS "zoneRevision",r.owner_lifecycle::text AS "lifecycleRevision",
       r.deletion_generation::text AS "deletionGeneration",r.protection_revision::text AS "protectionRevision"
FROM zones.zone z
JOIN semantic.erasure_zone_terminal r ON (r.partition_no,r.record_key)=(z.route/16,z.erasure_key)
JOIN semantic.erasure_progress w ON w.job_id=r.job_id AND w.at=r.at AND w.source_version=r.version
JOIN access.erasure e ON (e.route,e.account_id,e.version,e.at)=(w.route,w.account_id,r.version,r.at)
JOIN core.partition p ON p.partition_no=r.partition_no AND p.epoch=r.epoch
  AND p.write_state='active' AND p.position>=r.terminal_position
JOIN editorial.write_basis b ON (b.partition_no,b.epoch,b.position,b.transaction_id)=
  (r.partition_no,r.epoch,r.terminal_position,r.terminal_transaction)
JOIN semantic.erasure_locator l ON (l.partition_no,l.account_id,l.store,l.record_key,l.role)=
  (r.partition_no,e.account_id,'zone',r.record_key,'owner')
JOIN semantic.erasure_source_disposition d ON (d.partition_no,d.store,d.record_key)=(l.partition_no,l.store,l.record_key)
WHERE z.route=:zone_route::integer AND z.zone_id=:zone_id::uuid
  AND (e.route,e.account_id,e.version,e.at)=(z.route,:account_id::uuid,:version::integer,:at::text::timestamptz)
  AND l.state='minimized' AND d.disposition='retained-nonpersonal' AND d.native_xmin=z.xmin::text
  AND b.principal_kind='account' AND b.principal_id='00000000-0000-8000-8000-000000000001'
  AND b.client_id='internal-semantic-erasure'
  AND (z.transaction_id,z.revision,z.lifecycle_revision)=(r.terminal_transaction,r.terminal_revision,r.terminal_lifecycle)
  AND z.revision>r.owner_revision AND z.lifecycle_revision>r.owner_lifecycle
  AND z.owner_id IS NULL AND z.write_fenced AND NOT z.held AND NOT (z.withholding ? 'grants')
  AND z.deleted_at IS NULL AND z.restore_until IS NULL
  AND (z.state='purged' OR (z.state='active' AND z.visibility='public' AND z.public_ever))
LIMIT 1 FOR SHARE OF z,r,w,e,p,b,l,d;
