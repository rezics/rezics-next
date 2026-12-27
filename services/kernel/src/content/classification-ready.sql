-- The open-consumer partial index needs only one matching key, regardless of queue depth.
SELECT NOT EXISTS (
  SELECT 1 FROM core.history_event_consumer WHERE consumer = :consumer::text AND state = 'open'
) AS ready LIMIT 1;
