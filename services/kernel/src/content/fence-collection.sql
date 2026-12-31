-- Recheck the age and claims under the same lock as image publication.
-- A pending row itself is the receipt for a lost provider reply.
WITH admitted AS MATERIALIZED (
  SELECT media_id,container_id,collection_pending,purpose FROM content.media
  WHERE route=:route::integer AND media_id=:media_id::uuid
    AND claimed_at IS NULL AND state IN ('reserved','rejected') AND NOT erased
    AND (collection_pending OR created_at<=:at::timestamptz-interval '24 hours')
  FOR UPDATE
), fenced AS (
  UPDATE content.media AS m SET collection_pending=true,transaction_id=:transaction_id::uuid
  FROM admitted a WHERE m.route=:route::integer AND m.media_id=a.media_id AND NOT a.collection_pending
  RETURNING m.media_id
)
SELECT a.media_id::text AS "mediaId",a.container_id::text AS "containerId",
       a.purpose='avatar' AS avatar,a.collection_pending AS replay
FROM admitted a
WHERE a.collection_pending OR EXISTS (SELECT FROM fenced)
LIMIT 1;
