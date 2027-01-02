-- The next attempt seeks this same row until the storage provider confirms deletion.
WITH target AS MATERIALIZED (
  SELECT route,media_id,collection_pending,erased,trashed FROM content.media
  WHERE route=:route::integer AND container_id=:article::uuid
    AND purpose='blog-image' AND NOT storage_purged
  ORDER BY media_id LIMIT 1 FOR UPDATE
), retired AS (
  UPDATE content.media m SET erased=true,trashed=false,security_revision=m.security_revision+1
  FROM target t
  WHERE m.route=t.route AND m.media_id=t.media_id AND NOT t.collection_pending
    AND (NOT t.erased OR t.trashed)
  RETURNING m.media_id
)
SELECT media_id,collection_pending FROM target;
