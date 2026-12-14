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
    -- Canonical generation discovery reads the home counter and never receives
    -- a link event. Retire exactly the installed locator subscriber.
    SELECT count(*) = 1 AND bool_and(
      receipt.consumer = 'semantic_erasure_locator'
      AND (
        (receipt.state = 'completed' AND receipt.coordinate_only)
        OR (receipt.state = 'transferred' AND event.event_seq > 0
          AND NOT EXISTS (SELECT FROM access.erasure_locator_work w WHERE w.workflow_id=receipt.workflow_id)
          AND EXISTS (
            SELECT FROM core.outbox birth
            JOIN core.history_event_consumer parent USING(partition_no,position,event_seq)
            WHERE (birth.partition_no,birth.epoch,birth.position,birth.event_seq) =
                  (event.partition_no,event.epoch,event.position,0)
              AND birth.type='com.rezics.subject.created.v1' AND parent.consumer=receipt.consumer
              AND parent.state='completed'
              AND (EXISTS (SELECT FROM access.erasure_locator_work barrier
                           WHERE barrier.workflow_id=parent.workflow_id
                             AND barrier.effect=parent.consumer AND barrier.state='done' FOR SHARE)
                OR (parent.coordinate_only
                  AND NOT EXISTS (SELECT FROM access.erasure_locator_work w WHERE w.workflow_id=parent.workflow_id)
                  AND EXISTS (
                    SELECT FROM semantic.erasure_delivery d
                    JOIN semantic.erasure_source_commit c ON (c.partition_no,c.transaction_id,c.position,c.epoch)=
                      (d.partition_no,d.original_transaction_id,d.source_position,d.original_epoch)
                    WHERE (d.partition_no,d.source_position,d.original_epoch)=(event.partition_no,event.position,event.epoch)
                      AND d.complete FOR SHARE OF d,c
                  )))
            FOR SHARE OF parent
          ))
      )
    )
    FROM (
      SELECT consumer, state, coordinate_only, workflow_id FROM core.history_event_consumer
      WHERE (partition_no, position, event_seq) = (event.partition_no, event.position, event.event_seq)
      ORDER BY consumer LIMIT 2 FOR SHARE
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
