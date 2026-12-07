-- The caller completes the exact classified envelope in this transaction.
WITH wanted AS (SELECT :through::text::bigint AS through_position)
UPDATE semantic.relation_publication_scan AS scan SET through_position = wanted.through_position + 1
FROM wanted, semantic.relation_publication AS parked, core.partition AS home, core.consumer_checkpoint AS checkpoint
WHERE (scan.partition_no, scan.origin_epoch, scan.origin_position, scan.through_position) =
      (:partition::integer, :epoch::integer, :origin::text::bigint, wanted.through_position)
  AND NOT scan.barrier
  AND (parked.partition_no, parked.origin_epoch, parked.origin_position, parked.generation) =
      (scan.partition_no, scan.origin_epoch, scan.origin_position, scan.generation)
  AND parked.phase = 'projected' AND parked.withdrawal IS NULL
  AND (home.partition_no, home.epoch) = (scan.partition_no, scan.origin_epoch) AND home.write_state = 'active'
  AND (checkpoint.partition_no, checkpoint.epoch, checkpoint.position) =
      (scan.partition_no, scan.origin_epoch, scan.origin_position - 1) AND checkpoint.consumer = 'semantic_links'
  AND (EXISTS (
    SELECT FROM semantic.relation_publication AS finished
    WHERE (finished.partition_no, finished.origin_epoch, finished.origin_position) =
          (scan.partition_no, scan.origin_epoch, scan.through_position + 1)
      AND finished.phase = 'complete'
  ) OR EXISTS (
    SELECT FROM semantic.ordinary_link_delivery AS finished
    WHERE (finished.partition_no, finished.origin_epoch, finished.origin_position, finished.page_key) =
          (scan.partition_no, scan.origin_epoch, scan.through_position + 1, 'complete')
  ));
