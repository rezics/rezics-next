SELECT id, owner_id, version, listed, retired, definition, current_round
FROM openings.venue
WHERE route=0 AND id=:id AND version=:version AND owner_id IS NOT NULL
  AND NOT retired AND evaluate_at=:due::bigint
FOR UPDATE SKIP LOCKED;
