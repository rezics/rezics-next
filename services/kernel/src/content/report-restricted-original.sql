-- The report supplies the complete immutable revision address. Never follow
-- the current head or infer a missing revision from a target ID.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :target_id::uuid AS target_id, :kind::text AS kind,
         :revision_id::uuid AS revision_id
)
SELECT r.body
FROM input i
JOIN content.revision r ON r.route=i.route AND r.revision_id=i.revision_id
JOIN content.post p ON p.route=i.route AND p.post_id=r.post_id AND p.thread_id=r.thread_id
JOIN content.thread t ON t.route=i.route AND t.thread_id=p.thread_id
WHERE ((i.kind='thread' AND t.thread_id=i.target_id AND t.first_post_id=p.post_id)
    OR (i.kind='post' AND p.post_id=i.target_id))
  AND NOT p.author_erased AND p.purge_started_at IS NULL AND r.availability='available'
  AND (p.availability='erased' OR t.availability='erased' OR 'taken_down' IN (p.visibility,t.visibility)
    OR EXISTS (SELECT FROM content.post_revision_restriction h
       WHERE h.route=i.route AND h.revision_id=i.revision_id AND h.lifted_at IS NULL))
UNION ALL
SELECT r.body
FROM input i
JOIN content.manuscript d ON d.route=i.route AND d.document_id=i.target_id
JOIN content.manuscript b ON b.route=i.route AND b.catalogue_id=d.catalogue_id AND b.document_id=d.catalogue_id
JOIN content.manuscript_revision r ON r.route=i.route AND r.catalogue_id=d.catalogue_id
  AND r.document_id=i.target_id AND r.revision_id=i.revision_id
WHERE i.kind='manuscript' AND NOT d.author_erased AND NOT b.author_erased AND r.availability='available'
  AND (d.availability='erased' OR b.availability='erased' OR 'taken_down' IN (d.visibility,b.visibility)
    OR EXISTS (SELECT FROM content.manuscript_revision_restriction h
       WHERE h.route=i.route AND h.revision_id IN (i.revision_id,b.published_revision_id,d.head_revision_id)
         AND h.lifted_at IS NULL))
LIMIT 1;
