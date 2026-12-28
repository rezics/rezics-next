UPDATE library.fic SET draft=:draft::jsonb, updated_at=:at::timestamptz, revision=revision+1
WHERE route=:route AND account_id=:account_id AND id=:id AND revision=:revision AND revision<2147483647
RETURNING id, revision;
