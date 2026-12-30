-- A superseded worker cannot postpone the new turn. Park permanent financial
-- obligations outside the due index, and keep finite Checkout purges scheduled.
UPDATE commerce.erasure_progress SET next_run = CASE
  WHEN phase IN ('none','erased') THEN NULL
  WHEN :more::boolean THEN statement_timestamp()
  WHEN phase = 'retained' THEN
    CASE WHEN :retry_profile::boolean THEN LEAST(retention_expires_at, statement_timestamp() + interval '30 seconds')
         ELSE retention_expires_at END
  WHEN phase = 'pending' AND blocker IN (:financial::text, :policy::text) THEN NULL
  WHEN phase = 'pending' THEN statement_timestamp() + interval '10 seconds'
  ELSE statement_timestamp()
END
WHERE route = :route AND account_id = :account_id AND dispatch_turn = :turn::bigint;
