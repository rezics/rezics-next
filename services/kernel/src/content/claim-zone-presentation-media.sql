UPDATE content.media AS m
SET claimed_at = COALESCE(m.claimed_at, :at::timestamptz)
WHERE m.route = :route::integer AND m.container_id = :zone_id::uuid
  AND m.media_id = :media_id::uuid AND m.purpose = :purpose::text
  AND m.state = 'available' AND NOT m.erased AND NOT m.taken_down AND NOT m.collection_pending
  AND EXISTS (
    SELECT 1 FROM content.media_variant v WHERE v.route = m.route AND v.media_id = m.media_id
  )
RETURNING m.media_id;
