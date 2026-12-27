WITH page AS MATERIALIZED (
  SELECT round_id, status, snapshot->'terms' AS snapshot, resolved_at::float8 AS resolved_at
  FROM openings.attempt WHERE route=0 AND venue_id=:id AND round_id<:after
  ORDER BY round_id DESC LIMIT 21
)
SELECT p.round_id, p.status, p.snapshot, p.resolved_at, s.activity_id, s.seats, s.unit_price::float8 AS unit_price
FROM page p LEFT JOIN openings.seat s
  ON s.route=0 AND s.venue_id=:id AND s.round_id=p.round_id AND s.account_id=:account_id
ORDER BY p.round_id DESC;
