WITH due AS MATERIALIZED (
  SELECT route,voter_id FROM rating.erasure_dispatch
  WHERE due<=statement_timestamp()
  ORDER BY due,route,voter_id LIMIT 1 FOR UPDATE SKIP LOCKED
), claimed AS (
  UPDATE rating.erasure_dispatch d
  SET turn=turn+1,due=statement_timestamp()+interval '30 seconds'
  FROM due WHERE (d.route,d.voter_id)=(due.route,due.voter_id)
  RETURNING d.route,d.voter_id,d.dispatch_id,d.turn
)
SELECT route,voter_id,dispatch_id,turn::text AS turn FROM claimed LIMIT 1;
