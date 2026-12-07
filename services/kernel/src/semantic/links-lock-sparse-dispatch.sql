WITH wanted AS (SELECT :candidate::text::bigint AS candidate_position), admitted AS MATERIALIZED (
  SELECT scan.identity_basis
  FROM semantic.relation_publication_scan AS scan
  JOIN semantic.relation_publication AS parked USING (partition_no, origin_epoch, origin_position, generation)
  JOIN core.partition AS source USING (partition_no)
  JOIN core.consumer_checkpoint AS checkpoint USING (partition_no)
  CROSS JOIN wanted
  WHERE (scan.partition_no, scan.origin_epoch, scan.origin_position)
        = (:partition::integer, :epoch::integer, :origin::text::bigint)
    AND scan.through_position = :through::text::bigint AND NOT scan.barrier AND scan.identity_refresh IS NULL
    AND scan.identity_basis = :basis::jsonb
    AND (wanted.candidate_position = scan.through_position + 1 OR EXISTS (
      SELECT FROM semantic.relation_publication_scan_deferred AS held
      WHERE (held.partition_no, held.origin_epoch, held.origin_position, held.deferred_position) =
            (scan.partition_no, scan.origin_epoch, scan.origin_position, wanted.candidate_position)
        AND held.wake_revision > held.checked_revision AND NOT held.requires_ordered
    ))
    AND NOT EXISTS (
      SELECT FROM semantic.relation_publication_scan_deferred AS held
      WHERE (held.partition_no, held.origin_epoch, held.origin_position) =
            (scan.partition_no, scan.origin_epoch, scan.origin_position) AND held.requires_ordered
    )
    AND source.epoch = scan.origin_epoch AND source.write_state = 'active'
    AND checkpoint.consumer = 'semantic_links' AND checkpoint.epoch = scan.origin_epoch
    AND checkpoint.position = scan.origin_position - 1
    AND parked.phase = 'projected' AND parked.withdrawal IS NULL
    AND jsonb_array_length(parked.repair_page -> 'contexts') > 0
  FOR SHARE OF scan, parked NOWAIT
), basis AS MATERIALIZED (
  SELECT address.key::integer AS home, (address.value ->> 0)::integer AS epoch,
         (address.value ->> 1)::numeric AS generation
  FROM admitted CROSS JOIN LATERAL jsonb_each(admitted.identity_basis) AS address
), locked AS MATERIALIZED (
  SELECT basis.home FROM basis JOIN semantic.identity_home AS identity
    ON (identity.partition_no, identity.epoch, identity.generation) = (basis.home, basis.epoch, basis.generation)
  WHERE identity.write_state = 'active'
  ORDER BY identity.partition_no FOR SHARE OF identity NOWAIT
)
SELECT EXISTS (SELECT FROM admitted)
   AND (SELECT count(*) FROM locked) = (SELECT count(*) FROM basis) AS current;
