DELETE FROM openings.notice
WHERE route=0 AND account_id=:account_id AND venue_id=:id AND notice_id=:notice_id;
