DELETE FROM openings.notice
WHERE route=0 AND venue_id=:id AND account_id=:account_id AND slot='participant';
