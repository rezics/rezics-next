UPDATE content.knowledge_table SET deleted_at=NULL,version_id=:version::uuid
WHERE route=:route::integer AND owner_account_id=:owner::uuid AND table_id=:id::uuid
 AND deleted_at IS NOT NULL AND NOT legal_hold;
