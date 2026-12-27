-- One exact original publication and its current opening, independent of asynchronous directory rows.
SELECT t.board_id, o.recorded_at::text AS published_at, t.publication_place_id AS realm_id,
       CASE WHEN t.kind = 'discussion' AND t.visibility = 'published'
               AND NOT p.author_erased AND p.deleted_at IS NULL AND cardinality(t.publication_choices) > 0
               AND NOT EXISTS (
                 SELECT 1 FROM content.post_revision_restriction rr WHERE rr.route = t.route
                   AND rr.revision_id IN (p.head_revision_id, r.revision_id) AND rr.lifted_at IS NULL
               )
            THEN t.publication_choices ELSE '{}'::uuid[] END AS choices,
       (t.visibility IN ('published','protected') AND t.availability = 'available'
        AND p.visibility = 'published' AND p.availability = 'available' AND r.availability = 'available') AS active
FROM core.outbox o
JOIN content.thread t ON t.route = :route::integer AND t.thread_id = :thread_id::uuid AND t.first_post_id = :post_id::uuid
JOIN content.post p ON p.route = t.route AND p.thread_id = t.thread_id AND p.post_id = t.first_post_id
JOIN content.revision r ON r.route = p.route AND r.thread_id = p.thread_id AND r.post_id = p.post_id
  AND r.revision_id = :revision_id::uuid
WHERE o.partition_no = :partition_no::integer AND o.epoch = :epoch::integer AND o.position = :position::bigint
  AND o.id = :event_id::uuid AND o.type = 'com.rezics.content.post.published.v1' AND o.payload_state = 'present'
  AND o.data->>'threadId' = t.thread_id::text AND o.data->>'itemId' = p.post_id::text
  AND o.data->>'revisionId' = r.revision_id::text AND o.data->>'actorId' = p.author_account_id::text
  AND p.author_account_id = :actor_id::uuid
  AND date_trunc('milliseconds', o.recorded_at) = :occurred_at::timestamptz
LIMIT 1;
