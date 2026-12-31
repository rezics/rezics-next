-- Keep the poll marker and the author's immutable primary on the same Thread home.
-- A null binding is distinct from a bound opening with no primary Subject.
SELECT EXISTS (
         SELECT 1 FROM content.community_poll
         WHERE route = :route::integer AND thread_id = :thread_id::uuid AND question IS NOT NULL
       ) AS has_poll,
       binding.revision_id, binding.primary_subject_id
FROM (VALUES (1)) AS page(n)
LEFT JOIN (
  SELECT p.head_revision_id AS revision_id, t.discussion_subject_id AS primary_subject_id
  FROM content.thread t
  JOIN content.post p ON p.route = t.route AND p.thread_id = t.thread_id AND p.post_id = t.first_post_id
  WHERE :author_id::nullable(uuid) IS NOT NULL
    AND t.route = :route::integer AND t.thread_id = :thread_id::uuid
    AND t.kind = 'discussion' AND NOT t.video_comment AND t.visibility = 'published' AND t.availability = 'available'
    AND t.author_account_id = :author_id::nullable(uuid) AND p.author_account_id = :author_id::nullable(uuid)
    AND p.visibility = 'published' AND p.availability = 'available'
    AND NOT EXISTS (
      SELECT 1 FROM content.hosted_catalogue c WHERE c.route = p.route AND c.catalogue_id = p.post_id
    )
  LIMIT 1
) binding ON true
LIMIT 1;
