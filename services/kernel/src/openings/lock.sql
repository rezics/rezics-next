SELECT id, owner_id, version, listed, retired, definition, current_round
FROM openings.venue WHERE route=0 AND id=:id FOR UPDATE;
