-- unbound: Verify one retained span of at most 128 homes and its 17-key lookahead in one snapshot.
-- Only for a retained, empty mixed scan that now contains a Subject. The later
-- creation window must still own every new key, including its original event.
WITH span AS MATERIALIZED (
  SELECT :partition_no::integer AS first_partition, :through::integer AS last_partition,
    :bootstrap::uuid AS bootstrap, :consumer::text AS consumer
), additions AS MATERIALIZED (
  SELECT s.route/16 AS home,s.subject_id,s.recorded_transaction_id
  FROM span i CROSS JOIN LATERAL (
    SELECT s.route,s.subject_id,s.recorded_transaction_id FROM semantic.subject s
    WHERE s.route>=i.first_partition*16 AND s.route<(i.last_partition+1)*16
      AND (s.route%16<>0 OR s.subject_id<>'00000000-0000-0000-0000-000000000000'::uuid)
    ORDER BY s.route,s.subject_id LIMIT :lookahead::integer
  ) s
), owners AS MATERIALIZED (
  SELECT home.partition_no,p.epoch,p.write_state,p.position
  FROM span i
  CROSS JOIN LATERAL generate_series(i.first_partition,i.last_partition) AS home(partition_no)
  LEFT JOIN LATERAL (
    SELECT p.epoch,p.write_state,p.position FROM core.partition p
    WHERE p.partition_no=home.partition_no LIMIT 1
  ) p ON TRUE
), covered AS MATERIALIZED (
  SELECT a.subject_id
  FROM span i CROSS JOIN additions a JOIN owners p ON p.partition_no=a.home
  CROSS JOIN LATERAL (
    SELECT e.creation_position FROM semantic.public_filter_home_enrollment e
    WHERE (e.partition_no,e.bootstrap)=(a.home,i.bootstrap) AND e.owner_epoch=p.epoch
      AND e.complete AND e.receipt IS NOT NULL AND e.creation_consumer=i.consumer LIMIT 1
  ) e
  CROSS JOIN LATERAL (
    SELECT 1 FROM core.consumer_checkpoint c
    WHERE (c.partition_no,c.consumer)=(a.home,i.consumer) AND c.position=e.creation_position
      AND (c.epoch=p.epoch OR (c.position=0 AND c.epoch IS NULL)) LIMIT 1
  ) retained
  CROSS JOIN LATERAL (
    SELECT b.position FROM editorial.write_basis b
    WHERE (b.partition_no,b.transaction_id)=(a.home,a.recorded_transaction_id)
      AND b.epoch=p.epoch AND b.position>e.creation_position AND b.position<=p.position LIMIT 1
  ) birth
  CROSS JOIN LATERAL (
    SELECT 1 FROM core.outbox o
    WHERE (o.partition_no,o.position,o.event_seq)=(a.home,birth.position,0)
      AND o.epoch=p.epoch AND o.event_count=1 AND o.payload_state='present'
      AND o.type='com.rezics.subject.created.v1' AND o.subject=a.subject_id::text
      AND o.data->>'id'=o.subject
      AND NOT EXISTS (
        SELECT 1 FROM core.outbox extra
        WHERE (extra.partition_no,extra.position)=(a.home,birth.position) AND extra.event_seq>0
      ) LIMIT 1
  ) event
)
SELECT p.partition_no,p.epoch,p.write_state,NULL::integer AS route,NULL::text AS subject_id
FROM owners p
WHERE (SELECT count(*) FROM additions) BETWEEN 1 AND :lookahead::integer-1
  AND (SELECT count(*) FROM additions)=(SELECT count(*) FROM covered)
ORDER BY p.partition_no;
