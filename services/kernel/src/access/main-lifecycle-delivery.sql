-- The executor advances the locked partition exactly once, after this page.
INSERT INTO access.main_lifecycle_delivery
  (partition_no, position, epoch, source_epoch, revision, event_count, obligation_ordinal)
SELECT home.partition_no, home.position + 1, home.epoch, c.source_epoch, c.revision, :event_count::integer, o.ordinal
FROM core.partition home JOIN access.main_lifecycle_checkpoint c USING (partition_no)
LEFT JOIN access.auth_erasure_obligation o ON o.partition_no = home.partition_no
  AND o.route = :terminal_route::nullable(integer) AND o.account_id = :terminal_account::nullable(uuid)
WHERE home.partition_no = :partition_no::integer AND home.write_state = 'active'
  AND c.source_epoch = :source_epoch::integer AND c.revision = :revision::bigint
  AND (:terminal_account::nullable(uuid) IS NULL OR o.receipt_id IS NOT NULL)
FOR UPDATE OF home;
