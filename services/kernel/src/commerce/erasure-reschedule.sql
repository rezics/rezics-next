-- A superseded worker cannot postpone the new turn. Park permanent financial
-- obligations outside the due index, and keep finite Checkout purges scheduled.
UPDATE commerce.erasure_progress SET next_run = CASE
  WHEN phase IN ('none','erased') THEN NULL
  WHEN :more::boolean THEN statement_timestamp()
  WHEN phase = 'retained' THEN
    CASE WHEN :retry_evidence::boolean THEN LEAST(retention_expires_at, statement_timestamp() + interval '30 seconds')
         ELSE retention_expires_at END
  WHEN phase = 'pending' AND role_partition = 4096 AND blocker IN (:financial::text, :policy::text) THEN NULL
  WHEN phase = 'pending' THEN statement_timestamp() + interval '10 seconds' * (1 << wait_step)
  ELSE statement_timestamp()
END,
wait_step = CASE WHEN phase = 'pending' AND NOT :more::boolean THEN LEAST(wait_step + 1, 6) ELSE 0 END
WHERE route = :route AND account_id = :account_id AND dispatch_turn = :turn::text::bigint;
