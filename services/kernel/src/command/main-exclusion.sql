-- unbound: refuse fresh stages when reconciliation stalls. The installation
-- bounds pg_prepared_xacts at 256. Only the decision can release a stale lock.
SELECT pg_try_advisory_xact_lock(hashtextextended('main-authority:' || :account_id::text, 0))
  AND NOT EXISTS (
    SELECT FROM pg_prepared_xacts WHERE database = current_database() AND gid LIKE 'rzmain1:%'
      AND (prepared < statement_timestamp() - interval '30 seconds'
        OR prepared > statement_timestamp() + interval '5 seconds')
  ) AS held;
