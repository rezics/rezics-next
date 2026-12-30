-- One thread, its opening and the bounded set of requested parent or edit identities.
SELECT t.first_post_id AS "openingId", t.publication_place_id AS "placeId",
       t.reply_lock_reason IS NULL AS "repliesOpen", p.post_id AS "postId",
       p.author_account_id AS "authorId"
FROM content.thread t
CROSS JOIN LATERAL unnest(array_append(:post_ids::uuid[], t.first_post_id)) AS wanted(id)
CROSS JOIN LATERAL (
  SELECT post_id, author_account_id
  FROM content.post
  WHERE route = :route::integer AND thread_id = :thread_id::uuid AND post_id = wanted.id
    AND availability = 'available' AND visibility IN ('published', 'protected')
  LIMIT 1
) p
WHERE t.route = :route::integer AND t.thread_id = :thread_id::uuid
  AND t.availability = 'available' AND t.visibility IN ('published', 'protected');
