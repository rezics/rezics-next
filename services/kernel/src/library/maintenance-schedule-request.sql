-- Operator wake for one installed lane, preserving any active pass.
WITH changed AS (
UPDATE library.maintenance_schedule
SET due_at = LEAST(due_at, :now_at::timestamptz)
WHERE schedule = :schedule::text
RETURNING schedule
)
SELECT * FROM changed LIMIT 1;
