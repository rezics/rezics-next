INSERT INTO openings.venue (id, owner_id, listed, definition)
VALUES (:id, :owner_id, :listed, :definition::jsonb);
