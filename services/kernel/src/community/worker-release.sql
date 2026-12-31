WITH cadence AS (
  SELECT make_interval(mins => :period_minutes::integer) AS period
)
UPDATE community.worker_page
SET lease = NULL, again = false, attempt = :attempt::integer, member_home = :member_home::integer,
    due_at = CASE WHEN :delay_seconds::integer > 0 THEN statement_timestamp() + make_interval(secs => :delay_seconds::integer)
                  WHEN period > interval '0' THEN
                    date_bin(period, statement_timestamp(), timestamptz '2000-01-01 00:00:00+00') + period
                  ELSE statement_timestamp() END
FROM cadence
WHERE task = :task::text AND partition_no = :partition_no::integer
  AND locator = :locator::text AND lease = :lease::uuid;
