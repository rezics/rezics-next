WITH wanted AS (
  SELECT :partition::integer AS partition_no, :epoch::integer AS origin_epoch,
    :origin::text::bigint AS origin_position, :generation::integer AS generation,
    :previous::text::bigint AS previous_position, :through::text::bigint AS through_position,
    :barrier::boolean AS barrier, :identity_basis::jsonb AS identity_basis, :previous_basis::jsonb AS previous_basis
), owner AS MATERIALIZED (
  SELECT wanted.*
  FROM wanted
  JOIN semantic.relation_publication AS publication USING (partition_no, origin_epoch, origin_position, generation)
  JOIN core.partition AS home USING (partition_no)
  JOIN core.consumer_checkpoint AS checkpoint USING (partition_no)
  WHERE home.epoch = wanted.origin_epoch AND home.write_state = 'active'
    AND checkpoint.consumer = 'semantic_links' AND checkpoint.epoch = wanted.origin_epoch
    AND checkpoint.position = wanted.origin_position - 1
    AND publication.phase = 'projected' AND publication.withdrawal IS NULL
    AND jsonb_array_length(publication.repair_page -> 'contexts') > 0
  FOR SHARE OF publication SKIP LOCKED
), committed AS (
  INSERT INTO semantic.relation_publication_scan AS scan (
    partition_no, origin_epoch, origin_position, generation, through_position, barrier, identity_basis
  )
  SELECT partition_no, origin_epoch, origin_position, generation, through_position, barrier, identity_basis
  FROM owner
  WHERE owner.previous_position = owner.origin_position OR EXISTS (
    SELECT FROM semantic.relation_publication_scan AS prior
    WHERE (prior.partition_no, prior.origin_epoch, prior.origin_position, prior.generation, prior.through_position)
        = (owner.partition_no, owner.origin_epoch, owner.origin_position, owner.generation, owner.previous_position)
      AND NOT prior.barrier
  )
  ON CONFLICT (partition_no, origin_epoch, origin_position) DO UPDATE
  SET through_position = EXCLUDED.through_position, barrier = EXCLUDED.barrier,
      identity_basis = scan.identity_basis || EXCLUDED.identity_basis
  WHERE scan.generation = EXCLUDED.generation AND NOT scan.barrier
    AND scan.through_position = (SELECT previous_position FROM wanted)
    AND scan.identity_basis = (SELECT previous_basis FROM wanted) AND scan.identity_refresh IS NULL
  RETURNING partition_no, origin_epoch, origin_position, through_position
), dependencies AS (
  INSERT INTO semantic.relation_publication_scan_subject AS scope
    (partition_no, origin_epoch, origin_position, subject_id, blocked_from, redirect_sequence)
  SELECT committed.partition_no, committed.origin_epoch, committed.origin_position, subjects.subject_id, subjects.blocked_from,
         (:redirects::jsonb ->> subjects.subject_id::text)::integer
  FROM committed CROSS JOIN (
    SELECT subject_id, min(blocked_from) AS blocked_from FROM (
      SELECT * FROM jsonb_to_recordset(:subjects::jsonb) AS dependency(subject_id uuid, blocked_from bigint)
      UNION ALL SELECT unnest(:witnesses::uuid[]), NULL::bigint
    ) AS addressed GROUP BY subject_id
  ) AS subjects
  ON CONFLICT (partition_no, origin_epoch, origin_position, subject_id) DO UPDATE
  SET blocked_from = EXCLUDED.blocked_from
  WHERE EXCLUDED.blocked_from IS NOT NULL AND (scope.blocked_from IS NULL OR scope.blocked_from > EXCLUDED.blocked_from)
)
SELECT through_position::text FROM committed;
