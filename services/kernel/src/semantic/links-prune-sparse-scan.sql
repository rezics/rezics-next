WITH head AS MATERIALIZED (
  SELECT partition_no, origin_epoch, origin_position
  FROM semantic.relation_publication
  WHERE (partition_no, origin_epoch, origin_position, publication_id, generation) =
        (:partition::integer, :epoch::integer, :position::text::bigint, :publication_id::uuid, :generation::integer)
    AND phase = 'settling'
  FOR SHARE SKIP LOCKED
), page AS MATERIALIZED (
  SELECT scope.partition_no, scope.origin_epoch, scope.origin_position, scope.subject_id
  FROM head JOIN semantic.relation_publication_scan_subject AS scope USING (partition_no, origin_epoch, origin_position)
  ORDER BY scope.subject_id LIMIT 128 FOR UPDATE OF scope SKIP LOCKED
)
DELETE FROM semantic.relation_publication_scan_subject AS scope USING page
WHERE (scope.partition_no, scope.origin_epoch, scope.origin_position, scope.subject_id) =
      (page.partition_no, page.origin_epoch, page.origin_position, page.subject_id)
RETURNING scope.subject_id::text;
