SELECT EXISTS (SELECT 1 FROM openings.intent WHERE member AND route=0 AND venue_id=:id AND account_id=:account_id) AS member;
