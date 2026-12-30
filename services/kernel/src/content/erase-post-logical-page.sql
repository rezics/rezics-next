WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :post_ids::uuid[] AS post_ids,
    :author_id::uuid AS author_id, :deleted_at::timestamptz AS deleted_at
), post_change AS (
  UPDATE content.post AS post
  SET availability = 'erased',
      security_revision = post.security_revision + 1,
      deleted_at = input.deleted_at
  FROM input
  WHERE post.route = input.route
    AND post.post_id = ANY (input.post_ids)
    AND post.author_account_id = input.author_id AND NOT post.author_erased
    AND post.availability = 'available' AND post.purge_started_at IS NULL AND NOT post.purge_completed
  RETURNING post.route, post.thread_id, post.post_id, post.security_revision::text AS security_revision
), review_change AS (
  UPDATE content.thread AS thread
  SET review_live = false
  FROM post_change AS post
  WHERE thread.route = post.route
    AND thread.thread_id = post.thread_id
    AND thread.kind = 'review'
    AND thread.first_post_id = post.post_id
    AND thread.review_live
  RETURNING thread.thread_id
)
SELECT
  post.post_id::text AS "postId",
  post.security_revision AS "securityRevision",
  core.register_trash(post.route, input.author_id, 'post', post.post_id::text, post.thread_id::text,
                      input.deleted_at, gen_random_uuid()) AS deletion_id
FROM post_change AS post
CROSS JOIN input
ORDER BY array_position(input.post_ids, post.post_id);
