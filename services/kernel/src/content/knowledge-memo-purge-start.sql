UPDATE content.knowledge_memo
SET head_revision_id = NULL, purge_started_at = :at::text::timestamptz
WHERE route = :route::integer AND owner_account_id = :owner::uuid AND memo_id = ANY(:ids::uuid[])
  AND NOT legal_hold AND purge_started_at IS NULL;
