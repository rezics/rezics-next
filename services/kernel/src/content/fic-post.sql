-- Only the exact current head in its original published discussion can expose the extension.
WITH i AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :thread_id::uuid AS thread_id,
         :post_id::uuid AS post_id, :revision_id::uuid AS revision_id
)
SELECT r.fic, p.reply_to_post_id, t.publication_place_id
FROM i
JOIN content.revision r ON r.route=i.route AND r.revision_id=i.revision_id
  AND r.thread_id=i.thread_id AND r.post_id=i.post_id
JOIN content.post p ON p.route=i.route AND p.post_id=i.post_id
  AND p.thread_id=i.thread_id AND p.head_revision_id=i.revision_id
JOIN content.thread t ON t.route=i.route AND t.thread_id=i.thread_id
WHERE r.availability='available' AND r.fic IS NOT NULL
  AND p.availability='available' AND p.visibility='published'
  AND t.availability='available' AND t.visibility='published' AND t.kind='discussion'
LIMIT 1;
