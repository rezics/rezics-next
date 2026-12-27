DELETE FROM openings.notice
WHERE route=0 AND venue_id=:id AND round_id=:round_id AND kind IN ('poll','confirm','ready');
