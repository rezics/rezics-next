-- Coalesce elapsed ticks. A previous executor cannot settle a replacement lease.
UPDATE library.maintenance_schedule
SET ticket = NULL, lease_until = NULL, started_at = NULL, due_at = :next_at::timestamptz
WHERE schedule = :schedule::text AND ticket = :ticket::uuid;
