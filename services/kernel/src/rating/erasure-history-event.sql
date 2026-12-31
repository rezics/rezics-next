-- Physical delivery and source-slot custody are distinct. A previous payload-
-- bearing DBOS receipt, even a completed one, still needs its own retirement.
SELECT o.payload_state AS "payloadState", o.subject,o.data
FROM core.outbox o
JOIN core.partition p ON p.partition_no=o.partition_no AND p.epoch=o.epoch
  AND p.write_state='active' AND p.position>=o.position
JOIN core.consumer_checkpoint effects ON effects.partition_no=o.partition_no
  AND effects.epoch=o.epoch AND effects.consumer='effects' AND effects.position>=o.position
WHERE (o.partition_no,o.position,o.event_seq)=(:partition_no::integer,:position::text::bigint,:event_seq::integer)
  AND o.type=:event_type::text AND o.history_roles=:owner_count::integer
  AND (o.payload_state='present' OR (o.payload_state='minimized' AND o.subject IS NULL AND o.data='{}'::jsonb))
  AND (NOT :maintenance_actor::boolean OR (
    o.type IN ('com.rezics.rating.classification-ballot.changed.v1','com.rezics.rating.classification-ballot.cleanup.v1',
               'com.rezics.rating.vote.changed.v1','com.rezics.rating.segment.page.v1',
               'com.rezics.rating.voter-realm.changed.v1','com.rezics.rating.eligibility.changed.v1')
    AND o.history_roles=1 AND NOT EXISTS (
      SELECT FROM editorial.write_basis w WHERE (w.partition_no,w.position)=(o.partition_no,o.position)
    )
  ))
  -- User and projection writers share these event names. An already minimized
  -- event still needs its exact original actor and command receipt.
  AND (:maintenance_actor::boolean OR NOT (:ballot::boolean OR :vote::boolean) OR EXISTS (
    SELECT FROM editorial.write_basis w
    JOIN core.receipt r USING (partition_no,transaction_id,epoch,position)
    WHERE (w.partition_no,w.position,w.epoch)=(o.partition_no,o.position,o.epoch)
      AND w.actor_account_id=:actor_id::uuid AND r.actor_account_id=w.actor_account_id
      AND r.history_roles=o.history_roles
      AND ((:ballot::boolean AND (r.command_kind,r.history_kind_id) IN (
             ('rating.classification-ballot.set',7004),('rating.classification-ballot.clear',7005)))
        OR (:vote::boolean AND (r.command_kind,r.history_kind_id) IN (
             ('rating.vote.put',7000),('rating.identity.commit',7008))))
    FOR SHARE OF w,r
  ))
  AND (NOT :ballot::boolean OR EXISTS (
    SELECT FROM core.consumer_checkpoint b
    WHERE b.partition_no=o.partition_no AND b.epoch=o.epoch
      AND b.consumer='rating_classification_ballot' AND b.position>=o.position
    FOR SHARE OF b
  ))
  AND (o.type NOT IN ('com.rezics.rating.voter-realm.changed.v1','com.rezics.rating.eligibility.changed.v1') OR EXISTS (
    SELECT FROM core.history_event_consumer s
    WHERE (s.partition_no,s.position,s.event_seq)=(o.partition_no,o.position,o.event_seq)
      AND s.consumer='rating_segment_job' AND s.state='completed' AND s.coordinate_only
      AND s.workflow_id='fx:'||o.epoch||':'||o.partition_no||':'||o.position||':'||o.event_seq||':'||s.consumer
    FOR SHARE OF s
  ))
  AND ((NOT :vote::boolean AND o.type<>'com.rezics.rating.segment.page.v1') OR EXISTS (
    SELECT FROM core.history_event_consumer v
    WHERE (v.partition_no,v.position,v.event_seq)=(o.partition_no,o.position,o.event_seq)
      AND v.consumer='rating_aggregate' AND v.state='completed' AND v.coordinate_only
      AND v.workflow_id='fx:'||o.epoch||':'||o.partition_no||':'||o.position||':'||o.event_seq||':'||v.consumer
    FOR SHARE OF v
  ))
  AND NOT EXISTS (
    SELECT FROM core.history_event_consumer c
    WHERE (c.partition_no,c.position,c.event_seq)=(o.partition_no,o.position,o.event_seq)
      AND NOT (((:vote::boolean OR o.type='com.rezics.rating.segment.page.v1') AND c.consumer='rating_aggregate') OR
               (o.type IN ('com.rezics.rating.voter-realm.changed.v1','com.rezics.rating.eligibility.changed.v1')
                 AND c.consumer='rating_segment_job') OR
               (:continuation::boolean AND c.consumer IN ('identity_rating_repair_continuation','semantic_erasure_locator')))
  )
LIMIT 1 FOR SHARE OF o,p,effects;
