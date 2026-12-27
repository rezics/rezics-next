UPDATE content.thread
SET visibility = 'published', security_revision = security_revision + 1, published_at = :at::timestamptz,
    classification_choices = :choices::uuid[], publication_choices = :choices::uuid[],
    publication_revision_id = :publication_revision::uuid,
    publication_lineage = :lineage::jsonb,
    classification_revision = CASE WHEN cardinality(:choices::uuid[]) > 0 THEN 1 ELSE 0 END
WHERE route = :route::integer AND thread_id = :thread_id::uuid
  AND first_post_id = :post_id::uuid AND author_account_id = :author_id::uuid
  AND visibility = 'draft' AND availability = 'available'
  AND security_revision = :security_revision::bigint
RETURNING thread_id;
