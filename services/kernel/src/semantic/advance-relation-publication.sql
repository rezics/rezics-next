WITH wanted AS (
  SELECT :action::text AS action, :partition::integer AS partition_no, :epoch::integer AS origin_epoch,
    :position::text::bigint AS origin_position, :publication_id::uuid AS publication_id,
    :generation::integer AS generation
), successor AS (
  SELECT wanted.*, CASE wanted.action
    WHEN 'armed' THEN 'arming' WHEN 'projected' THEN 'armed'
    WHEN 'settling' THEN 'projected' WHEN 'retiring' THEN 'arming'
    WHEN 'abandoned' THEN 'retiring' WHEN 'complete' THEN 'settling'
  END AS before
  FROM wanted
), advanced AS (
UPDATE semantic.relation_publication AS publication
SET phase = CASE WHEN successor.action = 'abandoned' THEN 'queued' ELSE successor.action END,
    origin_input = CASE WHEN successor.action = 'complete' THEN NULL ELSE publication.origin_input END,
    generation = publication.generation + (successor.action = 'abandoned')::integer
FROM successor
WHERE (publication.partition_no, publication.origin_epoch, publication.origin_position, publication.generation)
    = (successor.partition_no, successor.origin_epoch, successor.origin_position, successor.generation)
  AND publication.publication_id = successor.publication_id AND publication.phase = successor.before
  AND publication.withdrawal IS NULL
  AND (successor.action <> 'settling' OR publication.repair_exhausted)
  AND (successor.action <> 'complete' OR NOT EXISTS (
    SELECT FROM semantic.relation_publication_scan_subject AS scope
    WHERE (scope.partition_no, scope.origin_epoch, scope.origin_position) =
          (publication.partition_no, publication.origin_epoch, publication.origin_position)
  ))
  AND (successor.action <> 'armed' OR NOT EXISTS (
    SELECT FROM semantic.relation_publication_delivery AS delivery
    WHERE (delivery.partition_no, delivery.origin_epoch, delivery.origin_position, delivery.generation)
        = (publication.partition_no, publication.origin_epoch, publication.origin_position, publication.generation)
      AND delivery.arm_receipt IS NULL
  ))
  AND (successor.action NOT IN ('abandoned', 'complete') OR NOT EXISTS (
    SELECT FROM semantic.relation_publication_delivery AS delivery
    WHERE (delivery.partition_no, delivery.origin_epoch, delivery.origin_position, delivery.generation)
        = (publication.partition_no, publication.origin_epoch, publication.origin_position, publication.generation)
      AND delivery.settlement_receipt IS NULL
  ))
RETURNING publication.partition_no, publication.origin_epoch, publication.origin_position, publication.phase
), released_scan AS (
  DELETE FROM semantic.relation_publication_scan AS scan USING advanced
  WHERE (scan.partition_no, scan.origin_epoch, scan.origin_position) =
        (advanced.partition_no, advanced.origin_epoch, advanced.origin_position)
    AND advanced.phase = 'complete'
)
SELECT phase FROM advanced;
