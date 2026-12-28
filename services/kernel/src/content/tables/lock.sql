SELECT version_id, legal_hold
FROM content.knowledge_table
WHERE route = :route AND owner_account_id = :owner AND table_id = :id
FOR UPDATE;
