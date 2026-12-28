DELETE FROM library.fic
WHERE route=:route AND account_id=:account_id AND id=:id AND revision=:revision
RETURNING id, revision;
