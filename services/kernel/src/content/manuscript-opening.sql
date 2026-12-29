-- Even the author uses the public selection in Reader. Only Studio can
-- observe an editing revision or that an opening correction is pending.
SELECT m.author_account_id, m.visibility, m.security_revision::text AS security_revision,
       r.revision_id, content.manuscript_title_value(r.route,r.catalogue_id,r.revision_id,r.title,r.title_editor_id) AS title,
       r.byline_subject_id, r.byline_label,
       r.licence, encode(r.body_sha256,'hex') AS sha256,
       CASE WHEN :owner::boolean THEN m.published_revision_id END AS published_revision_id,
       CASE WHEN :owner::boolean THEN
         coalesce(m.copy_source_revision_id,m.head_revision_id)<>m.published_revision_id
           OR (r.title='' AND r.revision_id<>m.published_revision_id)
       END AS opening_changed
FROM content.manuscript m
JOIN content.hosted_catalogue c ON (c.route,c.catalogue_id,c.manuscript_id)=(m.route,m.catalogue_id,m.document_id)
JOIN content.manuscript_revision r ON (r.route,r.catalogue_id,r.document_id)=(m.route,m.catalogue_id,m.document_id)
  AND r.revision_id=CASE WHEN :owner::boolean THEN m.head_revision_id ELSE m.published_revision_id END
WHERE m.route=:route::integer AND m.catalogue_id=:catalogue_id::uuid AND m.document_id=:catalogue_id::uuid
  AND c.thread_id IS NULL AND m.availability='available' AND NOT m.author_erased AND r.availability='available'
  AND (m.visibility='published' OR (:owner::boolean AND m.visibility='draft'))
  AND NOT EXISTS (
    SELECT 1 FROM content.manuscript_revision_restriction x
    WHERE (x.route,x.catalogue_id,x.document_id,x.revision_id)=(r.route,r.catalogue_id,r.document_id,r.revision_id)
      AND x.lifted_at IS NULL AND (x.mode='hard' OR NOT :owner::boolean))
LIMIT 1;
