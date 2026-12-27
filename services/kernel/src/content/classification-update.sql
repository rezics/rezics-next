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
    -- An unrelated filing must leave the last status decision intact, including a clear.
    status_selection_id = coalesce(:status_selection::nullable(uuid), t.status_selection_id),
    status_since_revision = CASE WHEN :status_selection::nullable(uuid) IS NULL
      THEN t.status_since_revision ELSE :status_since_revision::nullable(integer) END,
    status_choice_id = CASE WHEN :status_selection::nullable(uuid) IS NULL THEN t.status_choice_id ELSE :status_choice::nullable(uuid) END,
    -- Only uninterrupted first-publication assignments can justify a pending watch notice.
    publication_choices = ARRAY(
      SELECT value FROM unnest(t.publication_choices) AS original(value)
      WHERE value = ANY(:choices::uuid[])
    ),
    classification_revision = t.classification_revision + 1,
    -- Carry each uninterrupted approval through unrelated filings. A reapproval after removal
    -- or a change of opening has its own revision and cannot validate a delayed old event.
    approval_revisions = COALESCE((
      SELECT jsonb_object_agg(choice::text,
        CASE WHEN t.classification_opening = :approved_revision::nullable(uuid)
          THEN COALESCE((t.approval_revisions->>choice::text)::integer, t.classification_revision + 1)
          ELSE t.classification_revision + 1 END)
      FROM unnest(:approval_choices::uuid[]) approved(choice)
    ), '{}'::jsonb),
    approval_lineage = COALESCE((
      SELECT jsonb_object_agg(child,
        CASE WHEN t.classification_opening = :approved_revision::nullable(uuid)
          THEN COALESCE(t.approval_lineage->>child, parent) ELSE parent END)
      FROM jsonb_each_text(:approval_lineage::jsonb) edges(child, parent)
    ), '{}'::jsonb),
    classification_opening = :approved_revision::nullable(uuid)
FROM opening
WHERE (t.route, t.thread_id, t.first_post_id) = (opening.route, opening.thread_id, opening.post_id)
  AND t.board_id = :board_id::uuid AND t.publication_place_id = :realm_id::uuid
  AND t.kind = 'discussion' AND t.visibility = 'published' AND t.availability = 'available'
  AND t.classification_revision = :expected::integer;
