UPDATE openings.standing SET deleted_at=:at::text::timestamptz
WHERE route=0 AND account_id=:account_id AND id=:id AND revision=:revision AND deleted_at IS NULL
RETURNING id, revision AS version;
