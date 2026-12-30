UPDATE content.knowledge_table
SET row_count = :count, table_bytes = :body, version_id = :version, saved_at = :at::text::timestamptz
WHERE deleted_at IS NULL AND route = :route AND owner_account_id = :owner AND table_id = :id AND version_id = :expected AND NOT legal_hold;
