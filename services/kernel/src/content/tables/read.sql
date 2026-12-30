SELECT table_id, version_id, name, row_count, created_at, saved_at, table_bytes
FROM content.knowledge_table
WHERE deleted_at IS NULL AND route = :route AND owner_account_id = :owner AND table_id = :id;
