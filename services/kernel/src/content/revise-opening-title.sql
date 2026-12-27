-- Draft edits, including the publishing edit, determine the original title.
-- An edit after publication must never supply a new hit on an old publication event.
UPDATE content.thread
SET title = :title::text, security_revision = security_revision + 1,
    publication_title_unchanged = publication_title_unchanged
      AND (:draft::boolean OR title IS NOT DISTINCT FROM :title::text)
WHERE route = :route::integer AND thread_id = :thread_id::uuid
  AND first_post_id = :post_id::uuid AND author_account_id = :author_id::uuid
  AND security_revision = :security_revision::bigint AND availability = 'available'
  AND kind IN ('discussion','review')
RETURNING thread_id;
