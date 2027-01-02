-- Under the Page and article locks a saved image acquires exactly one permanent article owner.
WITH valid AS MATERIALIZED (
  SELECT m.route,m.media_id,m.claimed_at
  FROM content.media m
  WHERE m.route=:route::integer AND m.media_id=ANY(:ids::uuid[])
    AND m.container_id=:article::uuid AND m.purpose='blog-image'
    AND (m.claimed_at IS NOT NULL OR (:claim::boolean AND m.uploader_id=:actor::uuid))
    AND m.state='available' AND NOT m.erased AND NOT m.trashed AND NOT m.collection_pending
    AND NOT m.taken_down AND NOT m.storage_purged
    AND EXISTS (SELECT FROM content.media_variant v
                WHERE v.route=m.route AND v.media_id=m.media_id AND v.format='webp')
  ORDER BY m.media_id FOR UPDATE OF m
), claimed AS (
  UPDATE content.media m SET claimed_at=:at::text::timestamptz
  FROM valid v
  WHERE m.route=v.route AND m.media_id=v.media_id AND v.claimed_at IS NULL
    AND (SELECT count(*) FROM valid)=cardinality(:ids::uuid[])
  RETURNING m.media_id
)
SELECT count(*)::integer AS admitted FROM valid;
