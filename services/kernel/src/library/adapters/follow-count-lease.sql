-- One active four-lane scheduler. Each replacement starts at the native pending indexes.
WITH claimed AS (
  INSERT INTO library.maintenance_schedule AS lane (schedule, due_at, started_at, ticket, lease_until)
  VALUES (:schedule::text, statement_timestamp(), statement_timestamp(), :ticket::uuid,
          statement_timestamp() + interval '15 seconds')
  ON CONFLICT (schedule) DO UPDATE
  SET ticket = EXCLUDED.ticket, lease_until = EXCLUDED.lease_until,
      started_at = CASE WHEN lane.ticket = EXCLUDED.ticket THEN lane.started_at ELSE EXCLUDED.started_at END
  WHERE lane.ticket IS NULL OR lane.ticket = EXCLUDED.ticket OR lane.lease_until <= statement_timestamp()
  RETURNING ticket
)
SELECT ticket FROM claimed LIMIT 1;
