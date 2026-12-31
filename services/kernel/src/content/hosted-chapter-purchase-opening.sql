SELECT p.recorded_transaction_id AS "postTransactionId", p.security_revision::text AS "postRevision",
       t.recorded_transaction_id AS "threadTransactionId", t.security_revision::text AS "threadRevision"
FROM content.post p
JOIN content.thread t ON t.route = p.route AND t.thread_id = p.thread_id AND t.first_post_id = p.post_id AND NOT t.interactive_pilot
WHERE p.route = :route AND p.post_id = :post_id AND p.thread_id = :thread_id
  AND p.visibility = 'published' AND t.visibility = 'published'
  AND p.availability = 'available' AND t.availability = 'available'
  AND p.reply_to_post_id IS NULL AND NOT p.author_erased;
