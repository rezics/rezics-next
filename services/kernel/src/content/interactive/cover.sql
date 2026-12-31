-- A reviewer can see only an exact submitted Post image from the author.
-- The package does not confer a general media lookup or original download.
SELECT v.key, v.sha256, v.byte_count::integer AS "byteCount", v.media_type AS "mediaType"
FROM content.interactive_submission s
JOIN content.media m ON m.route=s.route AND m.media_id=s.cover_image_id
JOIN content.media_variant v ON v.route=m.route AND v.media_id=m.media_id
WHERE s.route=:route::integer AND s.approval_id=:approval::uuid AND s.state<>'withdrawn'
  AND m.container_id=s.thread_id AND m.uploader_id=s.author_id
  AND (m.claimed_item_id IS NULL OR m.claimed_item_id=COALESCE(s.post_id,(s.target->>'postId')::uuid))
  AND m.purpose='post-image' AND m.state='available'
  AND NOT m.erased AND NOT m.collection_pending AND NOT m.taken_down
  AND v.format='webp' AND v.media_type='image/webp' AND v.byte_count BETWEEN 1 AND 16777216
ORDER BY (v.width<=960) DESC, abs(960-v.width), v.width LIMIT 1;
