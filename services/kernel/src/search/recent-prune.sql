WITH due AS MATERIALIZED (
  SELECT partition_no,route,account_id,id FROM search.recent_search
  WHERE partition_no=:home::integer AND expires_at<=:cutoff::timestamptz
  ORDER BY expires_at,route,account_id,id LIMIT 100
)
DELETE FROM search.recent_search r USING due d
WHERE (r.partition_no,r.route,r.account_id,r.id)=(d.partition_no,d.route,d.account_id,d.id)
  AND r.expires_at<=:cutoff::timestamptz;
