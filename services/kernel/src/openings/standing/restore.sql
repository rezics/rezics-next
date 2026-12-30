UPDATE openings.standing SET deleted_at=NULL,revision=revision+1
WHERE route=0 AND account_id=:account_id AND id=:id AND deleted_at IS NOT NULL AND revision<2147483647
RETURNING id, revision AS version;
