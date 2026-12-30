UPDATE library.test_workspace_record
SET deletion_id=core.register_trash(:route::integer, :actor::uuid, 'library_workspace', entry_id::text,
                                    owner_id::text, clock_timestamp(), NULL),
    revision=revision+1, updated_at=clock_timestamp()
WHERE owner_id=:owner::uuid AND entry_id=:id::uuid AND deletion_id IS NULL
RETURNING entry_id;
