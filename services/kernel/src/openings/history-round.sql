SELECT a.round_id, a.status, a.snapshot->'terms' AS snapshot, a.resolved_at::float8 AS resolved_at,
       s.activity_id, s.seats, s.unit_price::float8 AS unit_price
FROM openings.attempt a
LEFT JOIN openings.seat s ON s.route=a.route AND s.venue_id=a.venue_id AND s.round_id=a.round_id AND s.account_id=:account_id
WHERE a.route=0 AND a.venue_id=:id AND a.round_id=:round_id;
