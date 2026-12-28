INSERT INTO content.knowledge_table
(route, owner_account_id, table_id, version_id, name, row_count, table_bytes, created_at, saved_at)
VALUES (:route, :owner, :id, :version, :name, :count, :body, :at::text::timestamptz, :at::text::timestamptz);
