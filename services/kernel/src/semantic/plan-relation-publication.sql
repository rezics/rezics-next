WITH planned AS MATERIALIZED (
  SELECT delivery.receiver_partition, delivery.ranges, (delivery.ordinality - 1)::integer AS page
  FROM ROWS FROM(jsonb_to_recordset(:deliveries::jsonb) AS (receiver_partition integer, ranges jsonb))
  WITH ORDINALITY AS delivery(receiver_partition, ranges, ordinality)
), arming AS (
  UPDATE semantic.relation_publication AS publication SET phase = 'arming'
  WHERE publication.partition_no = :partition::integer
    AND publication.origin_epoch = :epoch::integer
    AND publication.origin_position = :position::text::bigint
    AND publication.publication_id = :publication_id::uuid
    AND publication.generation = :generation::integer AND publication.phase = 'queued'
    AND (SELECT sum(jsonb_array_length(planned.ranges)) FROM planned) BETWEEN 1 AND publication.dirty_keys + 1
  RETURNING publication.partition_no, publication.origin_epoch, publication.origin_position, publication.generation
)
INSERT INTO semantic.relation_publication_delivery (
  partition_no, origin_epoch, origin_position, generation, page, receiver_partition, ranges
)
SELECT arming.partition_no, arming.origin_epoch, arming.origin_position, arming.generation,
  planned.page, planned.receiver_partition, planned.ranges
FROM arming CROSS JOIN planned
RETURNING page;
