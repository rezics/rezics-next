UPDATE content.post SET purge_completed = true, purge_after_at = NULL, purge_after_revision_id = NULL
WHERE route = :route::integer AND post_id = :post_id::uuid
  AND COALESCE(purge_after_at, '-infinity') = :after_at::text::timestamptz
  AND COALESCE(purge_after_revision_id, post_id) = :after_id::uuid
  AND availability = 'erased' AND purge_started_at IS NOT NULL AND NOT purge_completed;
