-- A frozen repair page and the native deletion already retain the wait across worker restarts.
-- A private, missing, or purging candidate needs a worker to resolve terminal authority.
SELECT home.partition_no, home.epoch, checkpoint.position::text AS checkpoint_position,
  publication.generation, scan.through_position::text AS scanned_through,
  scan.identity_basis, COALESCE(scan.barrier, false) AS barrier, basis.state AS basis_state,
  (
    SELECT future.position::text FROM core.outbox AS future
    WHERE (future.partition_no, future.epoch) = (home.partition_no, home.epoch)
      AND future.position > COALESCE(scan.through_position, publication.origin_position)
      AND future.type = 'com.rezics.semantic.links.changed.v1' AND future.payload_state = 'present'
    ORDER BY future.position DESC LIMIT 1
  ) AS pending_through
FROM unnest(:homes::integer[]) AS wanted(partition_no)
JOIN LATERAL (
  SELECT partition_no, epoch FROM core.partition
  WHERE partition_no = wanted.partition_no AND write_state = 'active' LIMIT 1
) AS home ON true
JOIN LATERAL (
  SELECT position FROM core.consumer_checkpoint
  WHERE partition_no = home.partition_no AND consumer = :consumer AND epoch = home.epoch LIMIT 1
) AS checkpoint ON true
JOIN LATERAL (
  SELECT origin_position, origin_input, withdrawn_candidates, generation FROM semantic.relation_publication
  WHERE (partition_no, origin_epoch, origin_position) = (home.partition_no, home.epoch, checkpoint.position + 1)
    AND phase = 'projected' AND withdrawal IS NULL
    AND jsonb_array_length(repair_page -> 'contexts') > 0
  LIMIT 1
) AS publication ON true
LEFT JOIN LATERAL (
  SELECT through_position, identity_basis, barrier FROM semantic.relation_publication_scan
  WHERE (partition_no, origin_epoch, origin_position, generation) =
        (home.partition_no, home.epoch, publication.origin_position, publication.generation)
  LIMIT 1
) AS scan ON true
CROSS JOIN LATERAL (
  SELECT CASE
    WHEN bool_or(identity.epoch IS DISTINCT FROM (stamp.value ->> 0)::integer
              OR identity.write_state IS DISTINCT FROM 'active'
              OR (identity.generation IS DISTINCT FROM (stamp.value ->> 1)::numeric
                  AND (identity.group_pending <> 0 OR identity.control_pending))) THEN 'unavailable'
    WHEN bool_or(identity.generation IS DISTINCT FROM (stamp.value ->> 1)::numeric) THEN 'changed'
    ELSE 'current'
  END AS state
  FROM jsonb_each(CASE WHEN NOT scan.barrier THEN scan.identity_basis END) AS stamp
  LEFT JOIN LATERAL (
    SELECT epoch, write_state, generation, group_pending, control_pending FROM semantic.identity_home
    WHERE partition_no = stamp.key::integer LIMIT 1
  ) AS identity ON true
) AS basis
WHERE EXISTS (
    SELECT
    FROM (
      SELECT (publication.origin_input ->> 'subject')::uuid AS subject_id,
             (publication.origin_input ->> 'slot')::uuid AS slot_id
    ) AS origin
    CROSS JOIN LATERAL (
      SELECT DISTINCT (change ->> 'statement')::uuid AS candidate_id
      FROM jsonb_array_elements(publication.origin_input -> 'changes') AS change
      WHERE (change ->> 'statement')::uuid <> ALL(publication.withdrawn_candidates)
    ) AS source
    LEFT JOIN LATERAL (
      SELECT route, candidate_id, slot_id, relation, erasure_private FROM semantic.candidate
      WHERE route = get_byte(uuid_send(origin.subject_id),10) * 256 + get_byte(uuid_send(origin.subject_id),11)
        AND subject_id = origin.subject_id AND candidate_id >= source.candidate_id
      ORDER BY candidate_id LIMIT 1
    ) AS candidate ON true
    LEFT JOIN LATERAL (
      SELECT state FROM semantic.record_lifecycle
      WHERE (route, subject_id, candidate_id) = (candidate.route, origin.subject_id, candidate.candidate_id)
      LIMIT 1
    ) AS lifecycle ON true
    HAVING bool_or(lifecycle.state = 'deleted')
      AND bool_and(candidate.candidate_id IS NOT DISTINCT FROM source.candidate_id
        AND candidate.slot_id = origin.slot_id
        AND candidate.relation AND NOT candidate.erasure_private
        AND COALESCE(lifecycle.state, 'active') IN ('active', 'deleted'))
  );
