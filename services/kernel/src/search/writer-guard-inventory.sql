-- Restored catalogues can predate the retained outbox. The named relay must
-- have exhausted this exact head. Never resubmit a dispatched or settled write.
SELECT key.id::text AS id
FROM core.partition owner
JOIN core.consumer_checkpoint c ON c.partition_no=owner.partition_no AND c.consumer=:consumer::text
CROSS JOIN unnest(:ids::uuid[]) AS key(id)
LEFT JOIN search.identity_writer w
  ON (w.partition_no,w.physical_target,w.original_id)=(owner.partition_no,:physical_target::text,key.id)
WHERE owner.partition_no=:partition_no::integer AND owner.write_state='active' AND owner.moved_to IS NULL
  AND owner.epoch=:epoch::integer AND owner.position=:position::text::bigint
  AND c.epoch=owner.epoch AND c.position=owner.position
  AND (w.original_id IS NULL OR (
    w.owner_epoch=owner.epoch AND w.closed_job IS NULL AND w.repair_locator IS NULL
    AND w.dispatch_state IN ('enrolled','cancelled')
  ))
ORDER BY key.id
LIMIT 100;
