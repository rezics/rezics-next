-- Preserve the requested order without walking the other nodes in this Post.
-- Run only inside the closing native Post disclosure snapshot.
SELECT entry.node_key, entry.citation
FROM content.post p
CROSS JOIN unnest(:node_keys::text[]) WITH ORDINALITY AS requested(node_key, position)
CROSS JOIN LATERAL (
  SELECT v.node_key, v.citation
  FROM content.post_video v
  WHERE v.route = :route::integer AND v.post_id = :post_id::uuid AND v.node_key = requested.node_key
    AND v.thread_id = :thread_id::uuid AND v.revision_id = :revision_id::uuid
    AND v.subject_id = :subject_id::uuid AND NOT v.suspended AND (:revealed::boolean OR NOT v.concealed)
  LIMIT 1
) entry
WHERE p.route = :route::integer AND p.thread_id = :thread_id::uuid AND p.post_id = :post_id::uuid
  AND p.head_revision_id = :revision_id::uuid AND p.visibility = 'published'
  AND p.availability = 'available' AND NOT p.author_erased
ORDER BY requested.position;
