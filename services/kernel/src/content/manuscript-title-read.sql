-- This is the entire private projection for a title editor.
SELECT m.author_account_id, m.head_revision_id, m.security_revision::text AS version,
       content.manuscript_title_value(m.route,m.catalogue_id,r.revision_id,r.title,r.title_editor_id) AS title
FROM content.manuscript m
JOIN content.hosted_catalogue c ON c.route=m.route AND c.catalogue_id=m.catalogue_id
  AND c.manuscript_id=m.document_id AND c.thread_id IS NULL
JOIN content.manuscript_revision r ON r.route=m.route AND r.catalogue_id=m.catalogue_id AND r.document_id=m.document_id
WHERE m.route=:route::integer AND m.catalogue_id=:catalogue_id::uuid AND m.document_id=m.catalogue_id
  AND m.visibility IN ('published','draft') AND m.availability='available' AND NOT m.author_erased
  AND r.revision_id=m.head_revision_id AND r.availability='available'
  AND NOT EXISTS (SELECT FROM content.erasure_fence f WHERE f.route=m.route
    AND f.account_id=m.author_account_id AND f.closed_at IS NOT NULL)
  AND NOT EXISTS (SELECT FROM content.manuscript_revision_restriction h
    WHERE h.route=m.route AND h.revision_id=m.head_revision_id AND h.mode='hard' AND h.lifted_at IS NULL)
LIMIT 1;
