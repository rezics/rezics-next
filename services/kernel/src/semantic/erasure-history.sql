-- Hold the exact source and the required Semantic receivers. The shared
-- adapter separately retires other owners' effects and verifies SDK custody.
WITH original AS MATERIALIZED (
  SELECT o.partition_no,o.epoch,o.position,o.event_seq,o.event_count,o.type,o.subject
  FROM core.outbox o
  JOIN core.partition p ON p.partition_no=o.partition_no AND p.epoch=o.epoch
    AND p.write_state='active' AND p.position>=o.position
  WHERE (o.partition_no,o.position,o.event_seq)=(:partition_no::integer,:position::text::bigint,:event_seq::integer)
    AND o.type=:event_type::text
    AND (o.payload_state='present' OR (o.payload_state='minimized' AND o.subject IS NULL AND o.data='{}'::jsonb))
  FOR SHARE OF o,p
), locator AS MATERIALIZED (
  SELECT c.state,c.coordinate_only,c.workflow_id
  FROM original o JOIN core.history_event_consumer c USING(partition_no,position,event_seq)
  WHERE c.consumer='semantic_erasure_locator'
  FOR SHARE OF c
), delivery AS MATERIALIZED (
  SELECT d.complete,d.original_transaction_id,d.original_epoch
  FROM original o JOIN semantic.erasure_delivery d
    ON (d.partition_no,d.source_position)=(o.partition_no,o.position)
  FOR SHARE OF d
)
SELECT NOT EXISTS (
    SELECT FROM unnest(:projections::text[]) AS needed(consumer)
    WHERE NOT EXISTS (
      SELECT FROM core.consumer_checkpoint p
      WHERE (p.partition_no,p.consumer,p.epoch)=(o.partition_no,needed.consumer,o.epoch)
        AND p.position>=o.position
      FOR SHARE OF p
    )
  )
  AND NOT EXISTS (
    SELECT FROM unnest(:effects::text[]) AS needed(consumer)
    WHERE NOT EXISTS (
      SELECT FROM core.history_event_consumer c
      WHERE (c.partition_no,c.position,c.event_seq,c.consumer)=(o.partition_no,o.position,o.event_seq,needed.consumer)
        AND c.state='completed' AND c.coordinate_only
      FOR SHARE OF c
    )
  )
  AND (
    (l.state='completed' AND l.coordinate_only AND (
      (EXISTS(SELECT FROM delivery d WHERE d.complete AND (d.original_epoch IS NULL OR d.original_epoch=o.epoch))
        AND EXISTS(SELECT FROM access.erasure_locator_work w WHERE w.workflow_id=l.workflow_id
                   AND w.effect='semantic_erasure_locator' AND w.state='done' FOR SHARE))
      OR (o.type='com.rezics.subject.created.v1' AND o.event_seq=0
        AND NOT EXISTS(SELECT FROM access.erasure_locator_work w WHERE w.workflow_id=l.workflow_id)
        AND EXISTS(
          SELECT FROM delivery d JOIN semantic.erasure_source_commit c
            ON (c.partition_no,c.position,c.epoch,c.transaction_id)=
               (o.partition_no,o.position,o.epoch,d.original_transaction_id)
          WHERE d.complete AND d.original_epoch=o.epoch FOR SHARE OF c
        ))
      OR (
        -- Same conditions as the singleton progress fast path at admission.
        o.type='com.rezics.semantic.links.projected.v1' AND o.event_seq=0 AND o.event_count=1
        AND o.subject IS NULL AND NOT EXISTS(SELECT FROM delivery)
        AND NOT EXISTS(SELECT FROM access.erasure_locator_work w WHERE w.workflow_id=l.workflow_id)
        AND NOT EXISTS(SELECT FROM semantic.erasure_locator r
                       WHERE (r.partition_no,r.delivery_position)=(o.partition_no,o.position))
      )
    ))
    OR (l.state='transferred' AND o.event_seq>0
      AND o.type='com.rezics.semantic.subject_page.dependencies_changed.v1'
      AND NOT EXISTS(SELECT FROM access.erasure_locator_work w WHERE w.workflow_id=l.workflow_id)
      AND EXISTS(SELECT FROM delivery d WHERE d.complete)
      AND EXISTS(
        SELECT FROM core.outbox birth JOIN core.history_event_consumer parent USING(partition_no,position,event_seq)
        WHERE (birth.partition_no,birth.position,birth.epoch,birth.event_seq)=(o.partition_no,o.position,o.epoch,0)
          AND birth.type='com.rezics.subject.created.v1' AND parent.consumer='semantic_erasure_locator'
          AND parent.state='completed' AND parent.coordinate_only
          AND (EXISTS(SELECT FROM access.erasure_locator_work w
                      WHERE w.workflow_id=parent.workflow_id AND w.effect=parent.consumer AND w.state='done' FOR SHARE)
            OR (NOT EXISTS(SELECT FROM access.erasure_locator_work w WHERE w.workflow_id=parent.workflow_id)
              AND EXISTS(
                SELECT FROM delivery d JOIN semantic.erasure_source_commit c
                  ON (c.partition_no,c.position,c.epoch,c.transaction_id)=
                     (o.partition_no,o.position,o.epoch,d.original_transaction_id)
                WHERE d.complete AND d.original_epoch=o.epoch FOR SHARE OF c
              )))
        FOR SHARE OF parent
      ))
  ) AS ready
FROM original o CROSS JOIN locator l
LIMIT 1;
