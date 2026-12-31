-- One target-local pending reservation for each opaque transfer. A stale
-- start cannot increment twice, even after the matching finish was retried.
WITH id AS (
  SELECT :route::integer AS route,:population_id::uuid AS population_id,:dispatch_id::uuid AS dispatch_id
), started AS (
  INSERT INTO rating.erasure_population (route,population_id,dispatch_id)
  SELECT route,population_id,dispatch_id FROM id WHERE :start::boolean
  ON CONFLICT DO NOTHING RETURNING true AS changed
), ended AS (
  UPDATE rating.erasure_population p SET finished=true FROM id
  WHERE NOT :start::boolean AND NOT p.finished
    AND (p.route,p.population_id,p.dispatch_id)=(id.route,id.population_id,id.dispatch_id)
  RETURNING true AS changed
)
SELECT EXISTS(SELECT FROM started) OR EXISTS(SELECT FROM ended) AS changed,
       EXISTS(SELECT FROM rating.erasure_population p JOIN id USING(route,population_id,dispatch_id)
              WHERE :start::boolean OR p.finished) AS replayed LIMIT 1;
