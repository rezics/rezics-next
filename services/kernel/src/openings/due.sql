-- One index seek even when every active operator is waiting for new demand.
SELECT id, version, evaluate_at::float8 AS due, definition->'activities' AS activities
FROM openings.venue
WHERE route=0 AND owner_id IS NOT NULL AND NOT retired AND evaluate_at<=:now::bigint
ORDER BY evaluate_at, id LIMIT 12;
