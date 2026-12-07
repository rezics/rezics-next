SELECT partition_no, origin_epoch, origin_position::text, publication_id::text, dirty_keys,
  generation, phase, after_context::text, repair_page, repair_exhausted, withdrawn_candidates::text[], withdrawal, origin_input,
  phase = 'settling' AND EXISTS (
    SELECT FROM semantic.relation_publication_scan_subject AS scope
    WHERE (scope.partition_no, scope.origin_epoch, scope.origin_position) =
          (publication.partition_no, publication.origin_epoch, publication.origin_position)
  ) AS scan_pending
FROM semantic.relation_publication AS publication
WHERE partition_no = :partition::integer AND origin_epoch = :epoch::integer
  AND origin_position = :position::text::bigint
LIMIT 1;
