-- Only the terminal account workflow passes here after
-- clearing all opening payloads. A withdrawal never qualifies.
SELECT (
  SELECT h.editor_partition FROM content.manuscript_title_locator_home h
  WHERE h.route = m.route AND h.catalogue_id = m.catalogue_id
  ORDER BY h.editor_partition LIMIT 1
) AS editor_partition
FROM content.manuscript m
WHERE m.route = :route::integer AND m.catalogue_id = :catalogue_id::uuid
  AND m.document_id = m.catalogue_id AND m.author_erased AND m.availability = 'erased'
  AND NOT EXISTS (
    SELECT 1 FROM content.manuscript_revision r
    WHERE r.route = m.route AND r.catalogue_id = m.catalogue_id AND r.title_editor_id IS NOT NULL
  )
FOR SHARE OF m;
