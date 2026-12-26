WITH live AS MATERIALIZED (
  SELECT m.route, m.catalogue_id FROM content.manuscript m
  WHERE m.route = :route::integer AND m.catalogue_id = :catalogue_id::uuid
    AND m.document_id = m.catalogue_id AND m.availability = 'available'
    AND NOT m.author_erased AND m.visibility <> 'taken_down'
  FOR SHARE OF m
), registered AS (
  INSERT INTO content.manuscript_title_locator_home (route, catalogue_id, editor_partition)
  SELECT route, catalogue_id, :editor_partition::integer FROM live
  ON CONFLICT DO NOTHING
)
SELECT 1 FROM live;
