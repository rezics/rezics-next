DELETE FROM content.knowledge_table
WHERE route = :route AND owner_account_id = :owner AND table_id = :id AND version_id = :expected AND NOT legal_hold;
