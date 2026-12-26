-- The opening and every selected ancestor must be public even for a reader with privileged Access.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :thread_id::uuid AS thread_id, :ancestor_ids::uuid[] AS ancestor_ids
)
SELECT t.publication_place_id AS publication_place_id
FROM input i JOIN content.thread t ON t.route=i.route AND t.thread_id=i.thread_id
WHERE t.kind='discussion' AND NOT t.question AND t.first_post_id IS NOT NULL
  AND t.visibility='published' AND t.availability='available'
  AND NOT EXISTS (
    SELECT 1 FROM content.community_poll poll WHERE poll.route=i.route AND poll.thread_id=i.thread_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM unnest(array_prepend(t.first_post_id, i.ancestor_ids)) AS ancestor(post_id)
    WHERE NOT EXISTS (
      SELECT 1 FROM content.post p
      JOIN content.revision r ON r.route=i.route AND r.thread_id=i.thread_id
        AND r.post_id=p.post_id AND r.revision_id=p.head_revision_id AND r.availability='available'
      WHERE p.route=i.route AND p.thread_id=i.thread_id AND p.post_id=ancestor.post_id
        AND p.visibility='published' AND p.availability='available' AND NOT p.author_erased
        AND NOT EXISTS (
          SELECT 1 FROM content.post_revision_restriction restriction
          WHERE restriction.route=i.route AND restriction.revision_id=p.head_revision_id
            AND restriction.lifted_at IS NULL
        )
    )
  )
LIMIT 1;
