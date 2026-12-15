-- A read-only discovery prefix. Stop before probing beyond the first exact
-- episode. Every positive, empty or unavailable visit consumes one slot.
WITH RECURSIVE input AS NOT MATERIALIZED (
  SELECT :partition_no::integer AS first_home, :width::integer AS width,
         :cutoff::timestamptz AS cutoff, :after_time::nullable(timestamptz) AS after_time,
         :after_route::nullable(integer) AS after_route, :after_id::nullable(uuid) AS after_id
), frontier AS (
  SELECT 0 AS visited, 0 AS pending, NULL::integer AS route, NULL::uuid AS log_id,
         NULL::uuid AS account_id, NULL::uuid AS deletion_id, NULL::integer AS revision,
         NULL::timestamptz AS restore_until
  UNION ALL
  SELECT f.visited + 1, f.pending + CASE WHEN home.active THEN 0 ELSE 1 END,
         due.route, due.log_id, due.account_id, due.deletion_id, due.revision, due.restore_until
  FROM frontier AS f CROSS JOIN input
  LEFT JOIN LATERAL (
    SELECT true AS active
    FROM core.partition AS p
    WHERE p.partition_no = input.first_home + f.visited AND p.write_state = 'active'
    LIMIT 1
  ) AS home ON true
  LEFT JOIN LATERAL (
    SELECT log.route, log.log_id, log.account_id, log.deletion_id, log.revision, log.restore_until
    FROM library.published_log AS log
    WHERE home.active AND log.partition_no = input.first_home + f.visited
      AND log.deleted AND log.restore_until IS NOT NULL AND log.restore_until <= input.cutoff
      -- The previous tuple belongs only to the first home. Route -1 precedes
      -- every legal key even at PostgreSQL's minimum timestamp.
      AND (log.restore_until, log.route, log.log_id) > (
        CASE WHEN f.visited = 0 THEN COALESCE(input.after_time, '-infinity'::timestamptz)
             ELSE '-infinity'::timestamptz END,
        CASE WHEN f.visited = 0 THEN COALESCE(input.after_route, -1) ELSE -1 END,
        COALESCE(input.after_id, '00000000-0000-0000-0000-000000000000'::uuid)
      )
    ORDER BY log.restore_until, log.route, log.log_id LIMIT 1
  ) AS due ON true
  WHERE f.log_id IS NULL AND f.visited < input.width
)
SELECT visited, pending, route, log_id AS "logId", account_id AS "accountId",
       deletion_id AS "deletionId", revision, restore_until::text AS "restoreUntil"
FROM frontier ORDER BY visited DESC LIMIT 1;
