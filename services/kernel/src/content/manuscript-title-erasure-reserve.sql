-- Lock the opening again on the editor's transaction. Once the Book is
-- terminal its inverse cleanup can never race a late locator insertion.
WITH live AS MATERIALIZED (
  SELECT m.catalogue_id FROM content.manuscript m
  WHERE m.route = :book_route::integer AND m.catalogue_id = :catalogue_id::uuid
    AND m.document_id = m.catalogue_id AND m.availability = 'available'
    AND NOT m.author_erased AND m.visibility <> 'taken_down'
  FOR SHARE OF m
), registered AS (
  INSERT INTO content.manuscript_title_locator (route, editor_id, catalogue_id)
  SELECT :route::integer, :editor_id::uuid, catalogue_id FROM live
  ON CONFLICT DO NOTHING
)
SELECT 1 FROM live;
