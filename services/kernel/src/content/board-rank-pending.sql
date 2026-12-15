-- Coalesce only adjacent requested homes. Each recursive probe reads the oldest
-- nonzero rank on the next occupied route in board_thread_rank_refresh_idx.
WITH RECURSIVE requested AS MATERIALIZED (
  SELECT home, ordinal, home - row_number() OVER (ORDER BY home) AS run
  FROM unnest(:homes::integer[]) WITH ORDINALITY AS item(home, ordinal)
),
scan(next_route, end_route, due_home) AS (
  SELECT min(home) * 16, (max(home) + 1) * 16, NULL::integer
  FROM requested GROUP BY run
  UNION ALL
  SELECT CASE WHEN head.due THEN ((head.route >> 4) + 1) * 16 ELSE head.route + 1 END,
         scan.end_route,
         CASE WHEN head.due THEN head.route >> 4 END
  FROM scan
  CROSS JOIN LATERAL (
    SELECT candidate.route,
           candidate.rank_refreshed_at <= :at::timestamptz - INTERVAL '10 minutes' AS due
    FROM content.publication_policy_thread AS candidate
    WHERE candidate.route >= scan.next_route
      AND candidate.route < scan.end_route
      AND candidate.active_rank <> 0
    ORDER BY candidate.route, candidate.rank_refreshed_at, candidate.board_id, candidate.thread_id
    LIMIT 1
  ) AS head
  WHERE scan.next_route < scan.end_route
)
SELECT requested.home
FROM scan JOIN requested ON requested.home = scan.due_home
ORDER BY requested.ordinal;
