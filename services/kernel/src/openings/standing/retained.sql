SELECT id FROM openings.standing
WHERE route=0 AND account_id=:account_id AND id=:id AND deleted_at IS NOT NULL;
