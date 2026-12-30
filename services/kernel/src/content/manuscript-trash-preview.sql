SELECT content.manuscript_title_value(r.route,r.catalogue_id,r.revision_id,r.title,r.title_editor_id) AS title,
       d.visibility = 'published' AND book.visibility = 'published' AS public
FROM content.manuscript d
JOIN content.manuscript book USING (route,catalogue_id,author_account_id)
JOIN content.manuscript_revision r ON r.route = d.route AND r.catalogue_id = d.catalogue_id
  AND r.document_id = d.document_id AND r.revision_id = d.head_revision_id
WHERE d.route = :route::integer AND d.document_id = :id::uuid AND d.author_account_id = :owner_id::uuid
  AND book.document_id = d.catalogue_id AND NOT book.author_erased AND NOT d.author_erased
  AND (book.availability = 'available' OR d.document_id = d.catalogue_id)
  AND d.availability = 'erased' AND r.availability = 'available'
  AND 'taken_down' NOT IN (book.visibility,d.visibility)
  AND NOT EXISTS (SELECT 1 FROM content.manuscript_revision_restriction h WHERE h.route = d.route
    AND h.revision_id IN (d.head_revision_id,book.head_revision_id,d.published_revision_id,book.published_revision_id)
    AND h.lifted_at IS NULL)
LIMIT 1;
