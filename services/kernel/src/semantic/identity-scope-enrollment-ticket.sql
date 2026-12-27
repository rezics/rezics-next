-- Directory and prearm inverse must both have committed native receipts.
-- Stored curated sends also bind the exact paired transaction and Source owner.
SELECT i.partition_no,i.generation,i.original,i.registration,i.capture_id,i.transaction_id,c.epoch,c.position::text
FROM semantic.identity_scope_inverse i
JOIN semantic.identity_epoch_native_commit c
  ON (c.partition_no,c.transaction_id)=(i.partition_no,i.transaction_id) AND c.xmin=i.xmin
JOIN core.partition p ON p.partition_no=i.partition_no AND p.epoch=c.epoch AND p.position>=c.position
WHERE i.partition_no=:partition_no AND i.generation=:generation AND i.original=:original::uuid
  AND i.source_partition=:source_partition AND i.source_key=:source_key AND i.scope_id=:scope_id
  AND i.registration=:registration AND i.capture_id=:capture_id AND c.purpose='identity-scope-enrollment'
  AND p.write_state='active' AND p.moved_to IS NULL
  AND (:original::uuid='00000000-0000-0000-0000-000000000000' OR EXISTS(
    SELECT 1 FROM semantic.identity_epoch_prearm_inverse n
    JOIN semantic.identity_epoch_native_commit nc ON nc.partition_no=n.partition_no
      AND nc.transaction_id=n.transaction_id AND nc.xmin=n.xmin AND nc.purpose='identity-scope-enrollment'
    WHERE n.partition_no=i.partition_no AND n.generation=i.generation AND n.original=i.original
      AND n.scope_key=:scope_key AND n.registration=i.registration::text AND n.capture_id=i.capture_id::text
      AND n.source_partition=i.source_partition AND n.scope=:scope_json::jsonb AND NOT n.retired
      AND nc.epoch=p.epoch AND nc.position<=p.position
      AND (:source_epoch::nullable(integer) IS NULL OR (n.transaction_id=i.transaction_id
        AND n.source_owner_epoch=:source_epoch::nullable(integer) AND i.source=(:scope_json::jsonb->'source')))))
