-- A session and the Subject anchor can require two positions from the same home.
WITH input AS (SELECT :consumer::text AS consumer), behind AS (
  SELECT seen.partition_no, seen.epoch, seen.position,
         checkpoint.epoch AS checkpoint_epoch, checkpoint.position AS checkpoint_position
  FROM unnest(:partitions::integer[], :epochs::integer[], :positions::bigint[])
       WITH ORDINALITY AS seen(partition_no, epoch, position, ordinal)
  LEFT JOIN LATERAL (
    SELECT c.epoch, c.position FROM core.consumer_checkpoint AS c
    WHERE c.partition_no = seen.partition_no AND c.consumer = (SELECT consumer FROM input)
    LIMIT 1
  ) AS checkpoint ON true
  WHERE (checkpoint.epoch IS NULL OR (checkpoint.epoch, checkpoint.position) < (seen.epoch, seen.position))
    -- The relay has nothing to consume on a genuinely empty current home. A signed
    -- position-zero read of that home can precede the first checkpoint enrollment.
    AND NOT (seen.position = 0 AND EXISTS (
      SELECT FROM core.partition AS home
      WHERE home.partition_no = seen.partition_no AND home.write_state = 'active'
        AND home.epoch = seen.epoch AND home.position = 0
    ))
  ORDER BY seen.ordinal
  LIMIT 1
), checkpoint_result AS (
  SELECT behind.*, observation.*
  FROM behind
  -- Only the marked catalogue GET observes the missing row's owner in the refusing snapshot.
  LEFT JOIN LATERAL (
    SELECT owner.write_state AS owner_state, owner.epoch AS owner_epoch, owner.position AS owner_position,
           owner.position < behind.position AS owner_behind,
           first_event.event_seq IS NOT NULL AS first_present, scan.consumer IS NOT NULL AS scan_recorded,
           scan.observed_at >= first_event.recorded_at AS scan_since_first,
           effects.partition_no IS NOT NULL AS effects_registered,
           (effects.epoch, effects.position) >= (behind.epoch, behind.position) AS effects_covers
    FROM (VALUES (behind.partition_no)) AS required(home)
    LEFT JOIN core.partition AS owner ON owner.partition_no = required.home
    LEFT JOIN core.outbox AS first_event
      ON first_event.partition_no = required.home AND first_event.position = 1 AND first_event.event_seq = 0
    LEFT JOIN core.consumer_lag AS scan ON scan.consumer = (SELECT consumer FROM input)
    LEFT JOIN core.consumer_checkpoint AS effects ON effects.partition_no = required.home AND effects.consumer = 'effects'
    WHERE :observe_missing::boolean AND behind.checkpoint_position IS NULL AND behind.position > 0
    LIMIT 1
  ) AS observation ON true
  LIMIT 1
)
-- One native snapshot covers the checkpoint and unfinished merge.
-- Anchored reads can still inspect a maintenance suffix in their existing transaction.
SELECT c.*, pending.member_id IS NOT NULL AS pending_merge
FROM (VALUES (true)) AS request(required)
LEFT JOIN checkpoint_result AS c ON true
LEFT JOIN LATERAL (
  SELECT m.member_id FROM semantic.merge_member AS m
  WHERE :include_pending::boolean AND c.partition_no IS NULL
    AND m.route = :route::integer AND m.subject_id = :subject_id::uuid AND m.phase <> 'done'
  LIMIT 1
) AS pending ON true
WHERE c.partition_no IS NOT NULL OR pending.member_id IS NOT NULL
LIMIT 1;
