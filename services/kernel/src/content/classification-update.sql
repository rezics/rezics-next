-- Serialize against another decision and an edit of the opening. Never bind an approval to a later occurrence.
WITH opening AS (
  SELECT p.route, p.thread_id, p.post_id
  FROM content.post p
  WHERE p.route = :route::integer AND p.thread_id = :thread_id::uuid
    AND p.post_id = :opening_id::uuid AND p.head_revision_id = :opening_revision::uuid
    AND p.visibility = 'published' AND p.availability = 'available' AND NOT p.author_erased
  FOR UPDATE
)
UPDATE content.thread AS t
SET classification_choices = :choices::uuid[],
    -- Only uninterrupted first-publication assignments can justify a pending watch notice.
    publication_choices = ARRAY(
      SELECT value FROM unnest(t.publication_choices) AS original(value)
      WHERE value = ANY(:choices::uuid[])
    ),
    classification_revision = t.classification_revision + 1,
    classification_opening = :approved_revision::nullable(uuid)
FROM opening
WHERE (t.route, t.thread_id, t.first_post_id) = (opening.route, opening.thread_id, opening.post_id)
  AND t.board_id = :board_id::uuid AND t.publication_place_id = :realm_id::uuid
  AND t.kind = 'discussion' AND t.visibility = 'published' AND t.availability = 'available'
  AND t.classification_revision = :expected::integer
RETURNING t.classification_revision;
