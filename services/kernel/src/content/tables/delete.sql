UPDATE content.knowledge_table SET deleted_at = :at::text::timestamptz, version_id = :version
WHERE deleted_at IS NULL AND route = :route AND owner_account_id = :owner AND table_id = :id AND version_id = :expected AND NOT legal_hold;
