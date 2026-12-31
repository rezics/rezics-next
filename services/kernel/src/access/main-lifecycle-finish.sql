-- unbound: one local scan cursor and one lag row in the observed home.
-- A competing scan can repeat a visit, never count it twice or clear a
-- newer failure. A deferred visit rotates the cursor without clearing lag.
WITH advanced AS (
  UPDATE access.main_lifecycle_scan
  SET visit = visit + CASE WHEN :more::boolean THEN 1 ELSE 4 - visit % 4 END,
      started_at = CASE WHEN visit % 16384 = 0 THEN :began::text::timestamptz ELSE started_at END,
      last_sweep_at = CASE WHEN :last_home::boolean THEN statement_timestamp() ELSE last_sweep_at END,
      max_sweep_ms = CASE WHEN :last_home THEN greatest(max_sweep_ms,
        extract(epoch FROM statement_timestamp() - started_at)::float8 * 1000) ELSE max_sweep_ms END
  WHERE partition_no = 0 AND visit = :visit::bigint AND (visit / 4) % 4096 = :partition_no::integer
  RETURNING visit
), pending AS (
  INSERT INTO access.main_lifecycle_lag AS l (partition_no, pending_since, stalled_since, retry_at)
  SELECT :partition_no, :began::text::timestamptz, statement_timestamp(),
         CASE WHEN :failed::boolean THEN statement_timestamp() + interval '1 minute' END
  FROM advanced WHERE :failed OR :more
  ON CONFLICT (partition_no) DO UPDATE SET
    stalled_since = CASE WHEN :more THEN excluded.stalled_since ELSE l.stalled_since END,
    retry_at = excluded.retry_at
)
DELETE FROM access.main_lifecycle_lag
WHERE partition_no = :partition_no AND EXISTS (SELECT FROM advanced)
  AND NOT (:deferred::boolean OR :failed OR :more);
