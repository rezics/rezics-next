-- The caller completes the exact classified envelope in this transaction.
WITH wanted AS (SELECT :through::text::bigint AS through_position)
UPDATE semantic.relation_publication_scan AS scan SET through_position = wanted.through_position + 1
FROM wanted, semantic.relation_publication AS parked, core.partition AS home, core.consumer_checkpoint AS checkpoint
WHERE (scan.partition_no, scan.origin_epoch, scan.origin_position, scan.through_position) =
      (:partition::integer, :epoch::integer, :origin::text::bigint, wanted.through_position)
  AND NOT scan.barrier AND scan.identity_refresh IS NULL AND scan.identity_basis = :basis::jsonb
  AND NOT EXISTS (
    SELECT FROM jsonb_each(scan.identity_basis) AS stamp
    LEFT JOIN LATERAL (
      SELECT write_state FROM semantic.identity_home WHERE (partition_no, epoch, generation) =
        (stamp.key::integer, (stamp.value ->> 0)::integer, (stamp.value ->> 1)::numeric) LIMIT 1
    ) AS identity ON true
    WHERE identity.write_state IS DISTINCT FROM 'active'
  )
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
