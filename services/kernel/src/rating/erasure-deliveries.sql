WITH page AS MATERIALIZED (
  SELECT route,consumer,key FROM rating.realm_rank_delivery
  WHERE route=:route::integer AND key[1]=:voter_id::uuid AND consumer=:consumer::text
  ORDER BY consumer,key LIMIT 100 FOR UPDATE
)
DELETE FROM rating.realm_rank_delivery r USING page p
WHERE (r.route,r.consumer,r.key)=(p.route,p.consumer,p.key)
RETURNING r.consumer;
