SELECT account_id FROM openings.seat
WHERE route=0 AND venue_id=:id AND round_id=:round_id
LIMIT 2001;
