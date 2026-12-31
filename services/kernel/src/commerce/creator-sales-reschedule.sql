-- Immediate continuations queue behind other due homes. Idle and exhausted
-- attempts return to the next UTC slot without replaying missed cron ticks.
UPDATE commerce.creator_sales_sweep
SET lease_id = NULL,
    next_run = CASE
      WHEN :more::boolean THEN statement_timestamp()
      WHEN :retry_seconds::integer > 0 THEN statement_timestamp() + interval '1 second' * :retry_seconds::integer
      ELSE date_bin(interval '10 minutes', statement_timestamp(), timestamptz 'epoch') + interval '10 minutes'
    END,
    attempt = CASE WHEN :retry_seconds::integer > 0 THEN attempt + 1 ELSE 0 END
WHERE partition_no = :home AND lease_id = :lease::uuid;
