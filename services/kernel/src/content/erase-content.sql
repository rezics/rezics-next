-- unbound: one input route scopes the post, related thread and media updates; the checker does not trace route columns through data-modifying CTEs
-- Only terminal account disposal passes a null deletion time for a media object.
WITH input AS NOT MATERIALIZED (
  SELECT :kind::text AS kind, :route::integer AS route, :id::uuid AS id, :deleted_at::nullable(timestamptz) AS deleted_at
), post_change AS (
  UPDATE content.post SET availability = 'erased', security_revision = security_revision + 1,
    deleted_at = i.deleted_at
  FROM input i
  WHERE i.kind = 'post' AND content.post.route = i.route AND post_id = i.id
    AND i.deleted_at IS NOT NULL AND availability = 'available' AND NOT author_erased
    AND purge_started_at IS NULL AND NOT purge_completed
  RETURNING content.post.route, content.post.thread_id, content.post.post_id, security_revision::text
), review_change AS (
  UPDATE content.thread t SET review_live = false
  FROM post_change p CROSS JOIN input i
  WHERE t.route = i.route AND t.route = p.route AND t.thread_id = p.thread_id
    AND t.kind = 'review' AND t.first_post_id = p.post_id AND t.review_live
  RETURNING t.thread_id
), media_change AS (
  UPDATE content.media SET erased = true, trashed = i.deleted_at IS NOT NULL, security_revision = security_revision + 1
  FROM input i
  WHERE i.kind = 'media' AND content.media.route = i.route AND media_id = i.id
    AND NOT collection_pending AND (
      (i.deleted_at IS NOT NULL AND NOT erased AND state IN ('uploaded','available')
       AND NOT wiki_adopted AND claimed_realm_id IS NULL
       AND (claimed_at IS NULL OR purpose NOT IN ('zone-avatar','zone-header-artwork','blog-image'))
       AND (claimed_item_id IS NULL OR EXISTS (
         SELECT FROM content.post p WHERE p.route=i.route AND p.post_id=content.media.claimed_item_id
           AND p.author_account_id=content.media.uploader_id AND NOT p.author_erased
       )))
      OR (i.deleted_at IS NULL AND (NOT erased OR trashed))
    )
  RETURNING security_revision::text
)
SELECT security_revision FROM post_change
UNION ALL SELECT security_revision FROM media_change;
