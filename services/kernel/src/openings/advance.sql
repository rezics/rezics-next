UPDATE openings.venue
SET version=version+1, listed=:listed, retired=:retired, definition=:definition::jsonb,
    current_round=:current_round::nullable(jsonb)
WHERE route=0 AND id=:id AND version=:version;
