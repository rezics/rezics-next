DELETE FROM openings.standing
WHERE route=0 AND account_id=:account_id AND id=:id AND revision=:revision
RETURNING id, revision AS version;
