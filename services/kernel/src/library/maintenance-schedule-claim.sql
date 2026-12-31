-- Reacquire only an expired pass or renew the active executor's ticket.
WITH changed AS (
  UPDATE library.maintenance_schedule
  SET started_at = COALESCE(started_at, :slot_at::timestamptz),
      ticket = :ticket::uuid,
      lease_until = :now_at::timestamptz + interval '90 seconds'
  WHERE schedule = :schedule::text AND due_at <= :now_at::timestamptz
    AND (ticket IS NULL OR ticket = :ticket::uuid OR lease_until <= :now_at::timestamptz)
  RETURNING ticket, started_at::text AS started
)
SELECT * FROM changed LIMIT 1;
