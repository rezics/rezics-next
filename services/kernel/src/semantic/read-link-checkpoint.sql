-- A session and the Subject anchor can require two positions from the same home.
WITH input AS (
  SELECT :consumer::text AS consumer, :route::integer AS route, :subject_id::uuid AS subject_id,
         NULLIF(:anchor_epoch::integer, 0) AS anchor_epoch, :anchor_position::bigint AS anchor_position
), behind AS MATERIALIZED (
  SELECT seen.partition_no, seen.epoch, seen.position, seen.ordinal,
         checkpoint.epoch AS checkpoint_epoch, checkpoint.position AS checkpoint_position
  FROM unnest(:partitions::integer[], :epochs::integer[], :positions::bigint[])
       WITH ORDINALITY AS seen(partition_no, epoch, position, ordinal)
  LEFT JOIN LATERAL (
    SELECT c.epoch, c.position FROM core.consumer_checkpoint AS c
    WHERE c.partition_no = seen.partition_no AND c.consumer = (SELECT consumer FROM input)
    LIMIT 1
  ) AS checkpoint ON true
  WHERE checkpoint.epoch IS NULL OR (checkpoint.epoch, checkpoint.position) < (seen.epoch, seen.position)
), first_behind AS MATERIALIZED (
  SELECT * FROM behind ORDER BY ordinal LIMIT 1
), suffix_candidate AS MATERIALIZED (
  SELECT true AS can_check_suffix
  FROM first_behind AS first CROSS JOIN input
  WHERE first.partition_no = input.route / 16 AND first.epoch = input.anchor_epoch
    AND first.checkpoint_epoch = input.anchor_epoch AND first.checkpoint_position > 0
    AND input.anchor_position - first.checkpoint_position BETWEEN 1 AND :suffix_limit::bigint
), selected AS (
  SELECT first.*, false AS after_anchor FROM first_behind AS first
  UNION ALL
  (
    SELECT b.*, true AS after_anchor
    FROM behind AS b CROSS JOIN input CROSS JOIN suffix_candidate
    WHERE (b.partition_no <> input.route / 16 OR b.epoch <> input.anchor_epoch OR b.position > input.anchor_position)
    ORDER BY b.ordinal LIMIT 1
  )
), checkpoint_result AS (
  SELECT behind.*, observation.*
  FROM selected AS behind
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
), pending AS MATERIALIZED (
  SELECT m.member_id FROM semantic.merge_member AS m CROSS JOIN input
  WHERE (NOT EXISTS (SELECT FROM first_behind) OR EXISTS (SELECT FROM suffix_candidate))
    AND m.route = input.route AND m.subject_id = input.subject_id AND m.phase <> 'done'
  LIMIT 1
)
-- The fallback requirement and pending merge are facts from this snapshot. The caller
-- can use them only after independently proving the complete local suffix.
SELECT c.*, pending.member_id IS NOT NULL AS pending_merge,
       EXISTS (SELECT FROM suffix_candidate) AS can_check_suffix
FROM (VALUES (true)) AS request(required)
LEFT JOIN checkpoint_result AS c ON true
LEFT JOIN pending ON true
WHERE c.partition_no IS NOT NULL OR pending.member_id IS NOT NULL
ORDER BY c.after_anchor NULLS FIRST;
