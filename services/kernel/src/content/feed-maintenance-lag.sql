-- unbound: one on-demand sample over at most 4096 installed homes. Return no account or discussion keys.
-- Only the expiry heads are needed, regardless of retained history or backlog size.
WITH policy AS MATERIALIZED (
  SELECT statement_timestamp() - :retention_ms::bigint * interval '1 millisecond' AS cutoff
), heads AS MATERIALIZED (
  SELECT p.write_state='active' AND p.moved_to IS NULL AS writable,
         LEAST(
           (SELECT occurred_at FROM content.feed_activity a
            WHERE a.partition_no=p.partition_no AND a.occurred_at <= (SELECT cutoff FROM policy)
            ORDER BY a.occurred_at LIMIT 1),
           (SELECT occurred_at FROM content.feed_inbox i
            WHERE i.partition_no=p.partition_no AND i.occurred_at <= (SELECT cutoff FROM policy)
            ORDER BY i.occurred_at LIMIT 1)
         ) AS oldest
  FROM core.partition p WHERE partition_no BETWEEN 0 AND 4095
), totals AS (
  SELECT count(*)::integer AS observed_homes,
         (count(oldest) FILTER (WHERE writable))::integer AS writable_due,
         (count(oldest) FILTER (WHERE NOT writable))::integer AS blocked_due,
         min(oldest) FILTER (WHERE writable) AS oldest_writable,
         min(oldest) FILTER (WHERE NOT writable) AS oldest_blocked
  FROM heads
), repair AS (
  SELECT repair_pending_since, repair_restarts
  FROM content.conversation_activity_episode
  WHERE opening AND repair_pending_since IS NOT NULL
  ORDER BY repair_pending_since, route, thread_id LIMIT 1
)
SELECT totals.observed_homes, 4096 - totals.observed_homes AS missing_homes,
       totals.writable_due, totals.blocked_due,
       extract(epoch FROM policy.cutoff - totals.oldest_writable)::float8 AS writable_overdue_seconds,
       extract(epoch FROM policy.cutoff - totals.oldest_blocked)::float8 AS blocked_overdue_seconds,
       extract(epoch FROM statement_timestamp() - repair.repair_pending_since)::float8 AS oldest_repair_seconds,
       CASE WHEN repair.repair_pending_since IS NOT NULL THEN coalesce(repair.repair_restarts, 0) END AS repair_restarts
FROM totals CROSS JOIN policy LEFT JOIN repair ON true;
