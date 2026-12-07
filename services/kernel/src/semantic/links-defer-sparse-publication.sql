WITH wanted AS (
  SELECT :partition::integer AS partition_no, :epoch::integer AS origin_epoch, :origin::text::bigint AS origin_position,
         :through::text::bigint AS through_position, :basis::jsonb AS identity_basis, :subjects::uuid[] AS subjects
), admitted AS MATERIALIZED (
  SELECT scan.partition_no, scan.origin_epoch, scan.origin_position, scan.through_position + 1 AS deferred_position,
         wanted.subjects, later.publication_id, holder.id AS holder_id
  FROM wanted JOIN semantic.relation_publication_scan AS scan USING (partition_no, origin_epoch, origin_position)
  JOIN semantic.relation_publication AS parked USING (partition_no, origin_epoch, origin_position, generation)
  JOIN semantic.relation_publication AS later ON (later.partition_no, later.origin_epoch, later.origin_position) =
       (scan.partition_no, scan.origin_epoch, scan.through_position + 1)
  JOIN core.partition AS home ON home.partition_no = scan.partition_no
  JOIN core.consumer_checkpoint AS checkpoint ON checkpoint.partition_no = scan.partition_no
  CROSS JOIN LATERAL semantic.relation_publication_source_wait(later.origin_input, later.withdrawn_candidates) AS source
  CROSS JOIN LATERAL (SELECT (later.origin_input ->> 'subject')::uuid AS id) AS holder
  CROSS JOIN LATERAL (
    SELECT 1 FROM semantic.record_lifecycle AS deletion
    WHERE deletion.route = get_byte(uuid_send(holder.id), 10) * 256 + get_byte(uuid_send(holder.id), 11)
      AND deletion.subject_id = holder.id AND deletion.candidate_id = source.held_candidate AND deletion.state = 'deleted'
    LIMIT 1 FOR SHARE SKIP LOCKED
  ) AS deletion
  WHERE scan.through_position = wanted.through_position AND scan.identity_basis = wanted.identity_basis
    AND NOT scan.barrier AND scan.identity_refresh IS NULL
    AND home.epoch = scan.origin_epoch AND home.write_state = 'active'
    AND checkpoint.epoch = scan.origin_epoch AND checkpoint.consumer = 'semantic_links'
    AND checkpoint.position = scan.origin_position - 1
    AND parked.phase = 'projected' AND parked.withdrawal IS NULL AND jsonb_array_length(parked.repair_page -> 'contexts') > 0
    AND later.withdrawal IS NULL
    AND (later.phase = 'armed' OR (later.phase = 'projected' AND jsonb_array_length(later.repair_page -> 'contexts') > 0))
    AND source.usable AND holder.id = ANY(wanted.subjects)
    AND NOT EXISTS (
      SELECT FROM semantic.relation_publication_scan_deferred AS held
      WHERE (held.partition_no, held.origin_epoch, held.origin_position) =
            (scan.partition_no, scan.origin_epoch, scan.origin_position) AND held.requires_ordered
    )
    AND NOT EXISTS (
      SELECT FROM unnest(wanted.subjects) AS subject(id)
      LEFT JOIN semantic.relation_publication_scan_subject AS scope ON
        (scope.partition_no, scope.origin_epoch, scope.origin_position, scope.subject_id) =
        (scan.partition_no, scan.origin_epoch, scan.origin_position, subject.id)
      LEFT JOIN semantic.relation_publication_scan_deferred AS held ON
        (held.partition_no, held.origin_epoch, held.origin_position, held.deferred_position) =
        (scope.partition_no, scope.origin_epoch, scope.origin_position, scope.deferred_position)
      WHERE scope.subject_id IS NULL OR scope.blocked_from IS NOT NULL OR held.deferred_position IS NOT NULL
    )
  FOR UPDATE OF scan SKIP LOCKED FOR SHARE OF parked, later SKIP LOCKED
), deferred AS (
  INSERT INTO semantic.relation_publication_scan_deferred (partition_no, origin_epoch, origin_position, deferred_position, holder_id)
  SELECT partition_no, origin_epoch, origin_position, deferred_position, holder_id FROM admitted
  ON CONFLICT DO NOTHING
  RETURNING partition_no, origin_epoch, origin_position, deferred_position
), witnessed AS (
  UPDATE semantic.relation_publication_scan_subject AS scope SET deferred_position = deferred.deferred_position
  FROM deferred JOIN admitted USING (partition_no, origin_epoch, origin_position, deferred_position)
  WHERE (scope.partition_no, scope.origin_epoch, scope.origin_position) =
        (deferred.partition_no, deferred.origin_epoch, deferred.origin_position)
    AND scope.subject_id = ANY(admitted.subjects)
)
UPDATE semantic.relation_publication_scan AS scan SET through_position = deferred.deferred_position
FROM deferred JOIN admitted USING (partition_no, origin_epoch, origin_position, deferred_position)
WHERE (scan.partition_no, scan.origin_epoch, scan.origin_position) =
      (deferred.partition_no, deferred.origin_epoch, deferred.origin_position)
RETURNING admitted.publication_id::text;
