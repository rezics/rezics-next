-- unbound: one statement snapshot for independent subscriptions on this database.
-- A missing row requires a full scan. A returned empty array proves coverage.
WITH requests AS MATERIALIZED (
  SELECT consumer, prior, pending
  FROM jsonb_to_recordset($1::jsonb) AS w(consumer text, prior text, revision text, pending integer[])
  JOIN core.relay_checkpoint_reset AS reset ON reset.singleton AND reset.revision::text=w.revision
), bounds AS (
  SELECT $2::integer AS points
), deltas AS MATERIALIZED (
  SELECT prior, ARRAY(
    SELECT partition_no FROM (
      (SELECT p.partition_no FROM core.partition p WHERE p.relay_head_xid >= pg_snapshot_xmax(prior::pg_snapshot)
       ORDER BY p.relay_head_xid LIMIT (SELECT points+1 FROM bounds))
      UNION ALL
      SELECT hit.partition_no FROM pg_snapshot_xip(prior::pg_snapshot) AS x(id)
      CROSS JOIN LATERAL (
        SELECT p.partition_no FROM core.partition p WHERE p.relay_head_xid=x.id
        ORDER BY p.partition_no LIMIT (SELECT points+1 FROM bounds)
      ) AS hit
    ) changed LIMIT (SELECT points+1 FROM bounds)
  ) AS changed
  FROM (SELECT DISTINCT prior FROM requests) cuts
), candidates AS MATERIALIZED (
  SELECT consumer, ARRAY(SELECT DISTINCT unnest(changed || pending)) AS homes
  FROM requests JOIN deltas USING (prior)
  WHERE cardinality(changed) <= (SELECT points FROM bounds)
), covered AS MATERIALIZED (
  SELECT * FROM candidates WHERE cardinality(homes) <= (SELECT points FROM bounds)
)
SELECT c.consumer, pg_current_snapshot()::text AS snapshot, waiting.positions, waiting.oldest,
       statement_timestamp()::text AS observed_at, lag.observed_at::text AS expected_at,
       lag.consumer IS NULL OR lag.oldest_pending_at IS DISTINCT FROM date_trunc('milliseconds',waiting.oldest)
         OR lag.observed_at <= statement_timestamp() - interval '60 seconds' AS due
FROM covered c
CROSS JOIN LATERAL (
  SELECT coalesce(json_agg(json_build_array(head.partition_no, head.position::text)
                           ORDER BY pending.recorded_at NULLS FIRST, head.partition_no), '[]'::json) AS positions,
         min(pending.recorded_at) AS oldest
  FROM unnest(c.homes) AS wanted(home)
  CROSS JOIN LATERAL (
    SELECT p.partition_no, p.position FROM core.partition p WHERE p.partition_no=wanted.home LIMIT 1
  ) AS head
  LEFT JOIN LATERAL (
    SELECT cc.position FROM core.consumer_checkpoint cc
    WHERE cc.partition_no=wanted.home AND cc.consumer=c.consumer LIMIT 1
  ) AS checkpoint ON true
  LEFT JOIN LATERAL (
    SELECT e.recorded_at FROM core.outbox e
    WHERE e.partition_no=wanted.home AND e.position=COALESCE(checkpoint.position, 0)+1 AND e.event_seq=0
    LIMIT 1
  ) AS pending ON true
  WHERE head.position>COALESCE(checkpoint.position,0)
) AS waiting
LEFT JOIN LATERAL (
  SELECT consumer, oldest_pending_at, observed_at FROM core.consumer_lag WHERE consumer=c.consumer LIMIT 1
) AS lag ON true;
