WITH incoming AS (
  SELECT :settle::boolean AS settle, :receipt::jsonb AS receipt
), active AS MATERIALIZED (
  SELECT publication.partition_no, publication.origin_epoch, publication.origin_position, publication.generation,
    incoming.settle, incoming.receipt
  FROM semantic.relation_publication AS publication CROSS JOIN incoming
  WHERE partition_no = :partition::integer AND origin_epoch = :epoch::integer
    AND origin_position = :position::text::bigint AND publication_id = :publication_id::uuid
    AND generation = :generation::integer
    AND ((incoming.settle AND phase IN ('settling', 'retiring')) OR (NOT incoming.settle AND phase = 'arming'))
  FOR UPDATE OF publication
)
UPDATE semantic.relation_publication_delivery AS delivery
SET arm_receipt = CASE WHEN active.settle THEN delivery.arm_receipt
                       ELSE active.receipt END,
    settlement_receipt = CASE WHEN active.settle THEN active.receipt
                              ELSE delivery.settlement_receipt END
FROM active
WHERE (delivery.partition_no, delivery.origin_epoch, delivery.origin_position, delivery.generation)
    = (active.partition_no, active.origin_epoch, active.origin_position, active.generation)
  AND delivery.page = :page::integer
  AND delivery.receiver_partition = :receiver_partition::integer
  AND ((active.settle AND delivery.settlement_receipt IS NULL)
    OR (NOT active.settle AND delivery.arm_receipt IS NULL))
RETURNING delivery.page;
