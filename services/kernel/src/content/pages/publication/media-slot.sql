SELECT v.width FROM content.media_variant v
JOIN content.media m USING(route,media_id)
WHERE v.route=:route::integer AND v.media_id=:media::uuid AND v.format='webp'
  AND m.purpose='blog-image' AND m.state='available' AND NOT m.storage_purged
  AND NOT m.erased AND NOT m.trashed AND NOT m.collection_pending AND NOT m.taken_down
ORDER BY v.width DESC LIMIT 1;
