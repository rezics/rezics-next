SELECT p.work_id AS "workId", p.programme_id AS "programmeId", p.thread_id AS "threadId",
       p.post_id AS "postId", p.revision_id AS "revisionId", encode(p.body_sha256, 'hex') AS sha256,
       c.thread_id AS "catalogueThreadId", c.security_revision::text AS "catalogueSecurityRevision",
       c.recorded_transaction_id AS "catalogueTransactionId"
FROM content.protected_work_placement p
JOIN content.post c ON c.route = p.route AND c.post_id = p.catalogue_id
WHERE p.route = :route AND p.catalogue_id = :catalogue_id
  AND p.publication_revision_id = :publication_revision_id AND p.occurrence_id = :occurrence_id
  AND p.body_language = :body_language AND NOT p.withdrawn
  AND c.availability = 'available' AND c.visibility = 'published'
  AND c.reply_to_post_id IS NULL AND NOT c.author_erased;
