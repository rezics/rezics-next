UPDATE library.test_workspace_record
SET deletion_id=NULL, revision=revision+1, updated_at=:at::timestamptz
WHERE owner_id=:owner::uuid AND entry_id=:id::uuid AND deletion_id=:deletion::uuid
RETURNING entry_id;
