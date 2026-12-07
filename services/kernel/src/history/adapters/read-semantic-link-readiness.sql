SELECT CASE
  WHEN home.partition_no IS NULL THEN 'semantic-link-home-unavailable'
  WHEN links.partition_no IS NULL THEN 'semantic-link-projection-pending'
  WHEN event.data ? 'context_repair' AND NOT EXISTS (
    SELECT 1 FROM semantic.relation_publication AS publication
    WHERE (publication.partition_no, publication.origin_epoch, publication.origin_position) =
      (event.partition_no, event.epoch, event.position)
      AND publication.publication_id::text = event.data #>> '{context_repair,publication_id}'
      AND publication.phase = 'complete' AND publication.origin_input IS NULL
  ) THEN 'semantic-link-publication-pending'
  WHEN effects.partition_no IS NULL THEN 'outbox-effects-not-dispatched'
  WHEN (
    SELECT count(*) = 2 AND bool_and(
      receipt.consumer IN ('semantic_erasure_locator', 'semantic_canonical_generation')
      AND receipt.state = 'completed' AND receipt.coordinate_only
    )
    FROM (
      SELECT consumer, state, coordinate_only FROM core.history_event_consumer
      WHERE (partition_no, position, event_seq) = (event.partition_no, event.position, event.event_seq)
      ORDER BY consumer LIMIT 3 FOR SHARE
    ) AS receipt
  ) IS NOT TRUE THEN 'semantic-link-effect-receipts-pending'
  WHEN NOT EXISTS (
    SELECT 1 FROM semantic.erasure_delivery AS delivery
    WHERE (delivery.partition_no, delivery.source_position) = (event.partition_no, event.position)
      AND delivery.complete
  ) THEN 'semantic-link-locator-delivery-pending'
  ELSE 'ready'
END AS disposition
FROM core.outbox AS event
LEFT JOIN core.partition AS home ON home.partition_no = event.partition_no
  AND home.epoch = event.epoch AND home.write_state = 'active' AND home.position >= event.position
LEFT JOIN core.consumer_checkpoint AS links ON links.partition_no = event.partition_no
  AND links.consumer = 'semantic_links' AND links.epoch = event.epoch AND links.position >= event.position
LEFT JOIN core.consumer_checkpoint AS effects ON effects.partition_no = event.partition_no
  AND effects.consumer = 'effects' AND effects.epoch = event.epoch AND effects.position >= event.position
WHERE (event.partition_no, event.position, event.event_seq) =
  (:partition::integer, :position::text::bigint, :event_seq::integer)
  AND event.type = :event_type::text AND event.payload_state = :payload_state::text
LIMIT 1;
