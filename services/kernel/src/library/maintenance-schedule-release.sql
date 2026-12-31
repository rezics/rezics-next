-- A graceful handoff leaves the interrupted cutoff and its native work intact.
UPDATE library.maintenance_schedule
SET ticket = NULL, lease_until = NULL
WHERE schedule = :schedule::text AND ticket = :ticket::uuid;
