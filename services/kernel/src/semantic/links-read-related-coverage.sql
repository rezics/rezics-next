WITH input AS (
  SELECT :subject::uuid AS subject_id, :route::integer AS route, :consumer::text AS consumer,
         :tail_limit::integer AS tail_limit
), behind AS MATERIALIZED (
  SELECT seen.partition_no, seen.epoch, seen.position, checkpoint.epoch AS checkpoint_epoch,
         checkpoint.position AS checkpoint_position
  FROM input
  CROSS JOIN unnest(:partitions::integer[], :epochs::integer[], :positions::bigint[])
    AS seen(partition_no, epoch, position)
  LEFT JOIN LATERAL (
    SELECT c.epoch, c.position FROM core.consumer_checkpoint c
    WHERE (c.partition_no, c.consumer) = (seen.partition_no, input.consumer) LIMIT 1
  ) checkpoint ON true
  WHERE checkpoint.epoch IS NULL OR (checkpoint.epoch, checkpoint.position) < (seen.epoch, seen.position)
), budget AS (
  SELECT input.tail_limit / GREATEST(1, (SELECT count(*)::integer FROM behind)) AS events FROM input
)
SELECT CASE
  WHEN EXISTS (
    SELECT FROM semantic.merge_member AS pending
    WHERE (pending.route, pending.subject_id) = (input.route, input.subject_id) AND pending.phase <> 'done'
  ) THEN 'waiting'
  WHEN NOT EXISTS (SELECT FROM behind) THEN 'checkpoint'
  WHEN NOT EXISTS (
    SELECT FROM semantic.subject AS anchor
    JOIN core.partition AS home ON home.partition_no = input.route / 16 AND home.write_state = 'active'
    WHERE (anchor.route, anchor.subject_id) = (input.route, input.subject_id) AND anchor.visibility = 'visible'
  ) THEN 'waiting'
  WHEN EXISTS (
    SELECT FROM semantic.relation_receiver_coverage AS receiver
    WHERE (receiver.route, receiver.subject_id) = (input.route, input.subject_id) AND receiver.pending
  ) THEN 'waiting'
  WHEN NOT EXISTS (
    SELECT FROM behind
    WHERE NOT EXISTS (
      SELECT
      FROM LATERAL (
        SELECT candidate.* FROM semantic.relation_publication_scan AS candidate
        WHERE (candidate.partition_no, candidate.origin_epoch, candidate.origin_position) =
              (behind.partition_no, behind.epoch, behind.checkpoint_position + 1)
          AND NOT candidate.barrier AND candidate.identity_refresh IS NULL
        LIMIT 1
      ) AS scan
      JOIN core.partition AS source USING (partition_no)
      WHERE behind.checkpoint_epoch = behind.epoch
        AND behind.position - scan.through_position <= budget.events
        AND source.epoch = behind.epoch AND source.position >= behind.position AND source.write_state = 'active'
        AND (
          SELECT 1 FROM semantic.relation_publication AS parked
          WHERE (parked.partition_no, parked.origin_epoch, parked.origin_position, parked.generation) =
                (scan.partition_no, scan.origin_epoch, scan.origin_position, scan.generation)
            AND parked.phase = 'projected' AND parked.withdrawal IS NULL
            AND jsonb_array_length(parked.repair_page -> 'contexts') > 0
          LIMIT 1
        ) IS NOT NULL
        AND (
          SELECT 1 FROM semantic.relation_publication_scan_subject AS dependency
          WHERE (dependency.partition_no, dependency.origin_epoch, dependency.origin_position, dependency.subject_id) =
                (scan.partition_no, scan.origin_epoch, scan.origin_position, input.subject_id)
            AND (dependency.blocked_from <= behind.position OR EXISTS (
              SELECT FROM semantic.relation_publication_scan_deferred AS held
              WHERE (held.partition_no, held.origin_epoch, held.origin_position, held.deferred_position) =
                    (dependency.partition_no, dependency.origin_epoch, dependency.origin_position, dependency.deferred_position)
                AND held.deferred_position <= behind.position
            ))
          LIMIT 1
        ) IS NULL
        AND NOT EXISTS (
          SELECT FROM semantic.relation_publication_scan_deferred AS held
          WHERE (held.partition_no, held.origin_epoch, held.origin_position) =
                (scan.partition_no, scan.origin_epoch, scan.origin_position) AND held.requires_ordered
        )
        AND NOT EXISTS (
          SELECT FROM jsonb_each(scan.identity_basis) AS stamp
          LEFT JOIN LATERAL (
            SELECT home.write_state FROM semantic.identity_home AS home
            WHERE (home.partition_no, home.epoch, home.generation) =
                  (stamp.key::integer, (stamp.value ->> 0)::integer, (stamp.value ->> 1)::numeric)
            LIMIT 1
          ) AS identity ON true
          WHERE identity.write_state IS DISTINCT FROM 'active'
        )
        AND (
          behind.position <= scan.through_position OR EXISTS (
              -- Echoed HTTP sessions can include the projector's own maintenance positions.
              SELECT FROM (
                SELECT tail.position, count(*) AS events,
                  min(tail.event_seq) = 0 AND max(tail.event_seq) = count(*) - 1
                  AND min(tail.event_count) = count(*) AND max(tail.event_count) = count(*)
                  AND bool_and(tail.payload_state = 'present' AND tail.type = ANY(:maintenance::text[])) AS complete
                FROM (
                  SELECT item.position, item.event_seq, item.event_count, item.payload_state, item.type
                  FROM core.outbox AS item
                  WHERE (item.partition_no, item.epoch) = (behind.partition_no, behind.epoch)
                    AND item.position > scan.through_position AND item.position <= behind.position
                  ORDER BY item.position, item.event_seq LIMIT (budget.events + 1)
                ) AS tail
                GROUP BY tail.position
              ) AS envelopes
              HAVING count(*) = behind.position - scan.through_position
                AND sum(envelopes.events) <= budget.events AND bool_and(envelopes.complete)
          )
        )
    )
  ) THEN 'scope'
  ELSE 'waiting'
END AS coverage
FROM input CROSS JOIN budget;
