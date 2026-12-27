-- Only the immutable opening owns the relationship. An appeal, access denial or
-- unexpired soft deletion supplies no authority to retire a link.
SELECT t.thread_id, t.publication_place_id AS realm_id
FROM content.post p
JOIN content.thread t ON t.route = p.route AND t.thread_id = p.thread_id AND t.first_post_id = p.post_id
WHERE p.route = :route::integer AND p.post_id = :post_id::uuid
  AND t.kind = 'discussion' AND t.publication_place_id <> :global_id::uuid
  AND (p.author_erased OR (p.availability = 'erased' AND
       (p.deleted_at IS NULL OR p.purge_started_at IS NOT NULL OR p.purge_completed)))
LIMIT 1;
