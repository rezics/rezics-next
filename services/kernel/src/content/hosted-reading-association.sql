-- Exact Book-home point, including an original's *current public opening*.
-- A saved publication can be historical. New associations require a nonempty
-- current publication and never use a chapter's private Subject references.
WITH input AS NOT MATERIALIZED (
  SELECT :catalogue_route::integer AS catalogue_route, :catalogue_id::uuid AS catalogue_id,
         :subject_id::uuid AS subject_id
)
SELECT c.route, c.catalogue_id, c.thread_id, c.publication_id, s.source_revision_id,
       m.published_revision_id AS opening_revision_id
FROM input i
JOIN content.hosted_catalogue c ON c.route=i.catalogue_route AND c.catalogue_id=i.catalogue_id
JOIN content.hosted_structure_revision s
  ON (s.route,s.catalogue_id,s.revision_id)=(c.route,c.catalogue_id,c.publication_id)
JOIN content.hosted_version_revision v
  ON (v.route,v.catalogue_id,v.revision_id)=(s.route,s.catalogue_id,s.revision_id)
JOIN content.hosted_tree_snapshot_version snapshot
  ON (snapshot.route,snapshot.catalogue_id,snapshot.generation_id,snapshot.sequence)
   = (v.route,v.catalogue_id,v.generation_id,v.sequence)
LEFT JOIN content.manuscript m
  ON (m.route,m.catalogue_id,m.document_id)=(c.route,c.catalogue_id,c.manuscript_id)
LEFT JOIN content.manuscript_revision opening
  ON (opening.route,opening.catalogue_id,opening.document_id,opening.revision_id)
   = (m.route,m.catalogue_id,m.document_id,m.published_revision_id)
WHERE s.kind='publication' AND v.revision_kind='publication' AND v.generation_kind='candidate'
  AND snapshot.placement_count > 0
  AND (c.thread_id IS NOT NULL OR (
    c.manuscript_id=c.catalogue_id AND m.visibility='published'
    AND m.availability='available' AND NOT m.author_erased
    AND opening.availability='available' AND i.subject_id=ANY(opening.subject_ids)
  ))
LIMIT 1;
