WITH request AS (SELECT :settle::boolean AS settle), active AS MATERIALIZED (
  SELECT publication.partition_no, publication.origin_epoch, publication.origin_position, publication.generation, request.settle
  FROM semantic.relation_publication AS publication CROSS JOIN request
  WHERE publication.partition_no = :partition::integer AND publication.origin_epoch = :epoch::integer
    AND publication.origin_position = :position::text::bigint AND publication.generation = :generation::integer
    AND publication.publication_id = :publication_id::uuid
    AND ((request.settle AND publication.phase IN ('settling', 'retiring'))
       OR (NOT request.settle AND publication.phase = 'arming'))
)
SELECT next.page, next.receiver_partition, next.ranges
FROM active
CROSS JOIN LATERAL (
  (
    SELECT delivery.page, delivery.receiver_partition, delivery.ranges
    FROM semantic.relation_publication_delivery AS delivery
    WHERE NOT active.settle AND delivery.arm_receipt IS NULL
      AND (delivery.partition_no, delivery.origin_epoch, delivery.origin_position, delivery.generation)
        = (active.partition_no, active.origin_epoch, active.origin_position, active.generation)
    ORDER BY delivery.page LIMIT 1
  )
  UNION ALL
  (
    SELECT delivery.page, delivery.receiver_partition, delivery.ranges
    FROM semantic.relation_publication_delivery AS delivery
    WHERE active.settle AND delivery.settlement_receipt IS NULL
      AND (delivery.partition_no, delivery.origin_epoch, delivery.origin_position, delivery.generation)
        = (active.partition_no, active.origin_epoch, active.origin_position, active.generation)
    ORDER BY delivery.page LIMIT 1
  )
) AS next
LIMIT 1;
