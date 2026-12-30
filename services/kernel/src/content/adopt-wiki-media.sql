-- Only adopted images already retained by their subject can enter shared
-- custody. The native row lock serializes this with uploader erasure.
UPDATE content.media m SET wiki_adopted=true
WHERE m.route=:route::integer AND m.media_id=ANY(:media_ids::uuid[])
  AND m.container_id=:subject_id::uuid AND m.purpose='cover' AND m.state='available'
  AND m.claimed_at IS NOT NULL AND NOT m.wiki_adopted AND NOT m.erased AND NOT m.collection_pending;
