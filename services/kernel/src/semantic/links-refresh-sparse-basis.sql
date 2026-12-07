WITH parked AS MATERIALIZED (
  SELECT scan.* FROM semantic.relation_publication_scan AS scan
  JOIN semantic.relation_publication AS publication USING (partition_no, origin_epoch, origin_position, generation)
  JOIN core.partition AS source USING (partition_no)
  JOIN core.consumer_checkpoint AS checkpoint USING (partition_no)
  WHERE (scan.partition_no, scan.origin_epoch, scan.origin_position) =
        (:partition::integer, :epoch::integer, :origin::text::bigint)
    AND NOT scan.barrier AND source.epoch = scan.origin_epoch AND source.write_state = 'active'
    AND checkpoint.consumer = 'semantic_links' AND checkpoint.epoch = scan.origin_epoch
    AND checkpoint.position = scan.origin_position - 1
    AND publication.phase = 'projected' AND publication.withdrawal IS NULL
    AND jsonb_array_length(publication.repair_page -> 'contexts') > 0
  FOR UPDATE OF scan SKIP LOCKED FOR SHARE OF publication SKIP LOCKED
), changed AS MATERIALIZED (
  SELECT parked.*, identity.partition_no AS home,
         jsonb_build_array(identity.epoch, identity.generation::text) AS stamp
  FROM parked CROSS JOIN LATERAL jsonb_each(parked.identity_basis) AS prior
  JOIN semantic.identity_home AS identity ON identity.partition_no = prior.key::integer
  WHERE identity.write_state = 'active' AND identity.epoch = (prior.value ->> 0)::integer
    AND identity.generation <> (prior.value ->> 1)::numeric
    AND identity.group_pending = 0 AND NOT identity.control_pending
  ORDER BY identity.partition_no LIMIT 1 FOR SHARE OF identity SKIP LOCKED
), page AS MATERIALIZED (
  SELECT addressed.subject_id, addressed.redirect_sequence
  FROM changed CROSS JOIN LATERAL (
    SELECT scope.subject_id, scope.redirect_sequence FROM semantic.relation_publication_scan_subject AS scope
    WHERE (scope.partition_no, scope.origin_epoch, scope.origin_position, scope.subject_home) =
          (changed.partition_no, changed.origin_epoch, changed.origin_position, changed.home)
      AND scope.subject_id > COALESCE(CASE WHEN changed.identity_refresh -> 'stamp' = changed.stamp
        AND (changed.identity_refresh ->> 'home')::integer = changed.home
        THEN (changed.identity_refresh ->> 'after')::uuid END, '00000000-0000-0000-0000-000000000000'::uuid)
    ORDER BY scope.subject_id LIMIT 65
  ) AS addressed
), result AS MATERIALIZED (
  SELECT changed.*,
    EXISTS (
      SELECT FROM (SELECT * FROM page ORDER BY subject_id LIMIT 64) AS checked
      LEFT JOIN LATERAL (
        SELECT redirect.target, redirect.sequence FROM semantic.redirect
        WHERE redirect.route = get_byte(uuid_send(checked.subject_id), 10) * 256 + get_byte(uuid_send(checked.subject_id), 11)
          AND redirect.subject_id = checked.subject_id
        ORDER BY redirect.sequence DESC LIMIT 1
      ) AS current ON true
      WHERE current.target IS NOT NULL OR COALESCE(current.sequence, 0) <> checked.redirect_sequence
    ) AS redirected,
    (SELECT page.subject_id FROM page ORDER BY page.subject_id OFFSET 63 LIMIT 1) AS after,
    EXISTS (SELECT FROM page OFFSET 64) AS more
  FROM changed
)
UPDATE semantic.relation_publication_scan AS scan
SET barrier = result.redirected,
    identity_refresh = CASE WHEN NOT result.redirected AND result.more
      THEN jsonb_build_object('home', result.home, 'stamp', result.stamp, 'after', result.after) END,
    identity_basis = CASE WHEN NOT result.redirected AND NOT result.more
      THEN jsonb_set(scan.identity_basis, ARRAY[result.home::text], result.stamp) ELSE scan.identity_basis END
FROM result
WHERE (scan.partition_no, scan.origin_epoch, scan.origin_position) =
      (result.partition_no, result.origin_epoch, result.origin_position)
RETURNING scan.through_position::text;
