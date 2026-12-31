-- Reselect an interrupted lane on restart. A new lane begins at its first future UTC tick.
INSERT INTO library.maintenance_schedule (schedule, due_at)
VALUES (:schedule::text, :next_at::timestamptz)
ON CONFLICT (schedule) DO NOTHING;
