SELECT id, revision, preferences
FROM openings.standing
WHERE route=0 AND account_id=:account_id AND id=:id
FOR UPDATE;
