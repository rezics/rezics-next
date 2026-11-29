SELECT m.media_id, m.purpose,
       COALESCE((
         SELECT jsonb_agg(jsonb_build_object('format', v.format, 'width', v.width, 'height', v.height))
         FROM content.media_variant v
         WHERE v.route = m.route AND v.media_id = m.media_id
       ), '[]')::text AS variants_json
FROM content.media m
WHERE m.route = :route::integer AND m.container_id = :zone_id::uuid
  AND m.media_id = ANY(:media_ids::uuid[])
  AND m.purpose IN ('zone-avatar', 'zone-header-artwork')
  AND m.state = 'available' AND m.claimed_at IS NOT NULL
  AND NOT m.erased AND NOT m.taken_down AND NOT m.collection_pending;
