WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :thread_id::uuid AS thread_id, :post_id::uuid AS post_id,
         :revision_id::uuid AS revision_id, :author_id::uuid AS author_id, :transaction_id::uuid AS transaction_id
)
SELECT EXISTS (
  SELECT 1 FROM input i
  JOIN content.thread t
    ON t.route = i.route AND t.thread_id = i.thread_id AND t.first_post_id = i.post_id
  JOIN content.post p
    ON p.route = i.route AND p.thread_id = t.thread_id AND p.post_id = i.post_id
  JOIN content.revision r
    ON r.route = i.route AND r.thread_id = t.thread_id AND r.post_id = p.post_id AND r.revision_id = i.revision_id
  WHERE t.author_account_id = i.author_id AND p.author_account_id = i.author_id AND NOT p.author_erased
    AND p.reply_to_post_id IS NULL AND r.recorded_transaction_id = i.transaction_id
    AND (NOT :require_public::boolean OR (
      t.visibility = 'published' AND p.visibility = 'published'
      AND t.availability = 'available' AND p.availability = 'available' AND r.availability = 'available'
    ))
) AS found
LIMIT 1;
