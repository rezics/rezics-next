UPDATE content.conversation SET deleted_at=NULL,revision_id=:version::uuid
WHERE route=:route::integer AND owner_account_id=:owner::uuid AND conversation_id=:id::uuid
 AND deleted_at IS NOT NULL AND public_id IS NULL;
