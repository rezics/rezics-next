-- No object key, source URL or storage capability is ever returned.
SELECT media_type, purpose, claimed_at IS NOT NULL AND NOT EXISTS (
  SELECT 1
  FROM content.post p
  JOIN content.thread t ON t.route = p.route AND t.thread_id = p.thread_id
  WHERE p.route = m.route AND p.post_id = m.claimed_item_id AND t.interactive_pilot
) AS claimed
FROM content.media m
WHERE route = :route::integer AND media_id = :id::uuid AND uploader_id = :owner_id::uuid
  AND state IN ('uploaded','available') AND erased AND trashed AND NOT taken_down AND NOT collection_pending
LIMIT 1;
