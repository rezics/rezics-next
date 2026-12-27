SELECT EXISTS (SELECT 1 FROM openings.attempt WHERE route=0 AND venue_id=:id AND status='booked') AS booked;
