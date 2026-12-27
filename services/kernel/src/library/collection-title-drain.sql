-- A maintenance ticket names a build and version. A parent-locked erasure
-- command removes any local derivative, even when native evidence must survive.
WITH parent AS MATERIALIZED (
  SELECT route, collection_id, build FROM library.collection_title_index
  WHERE (route,collection_id)=(:route::integer,:collection_id::uuid)
    AND (:build::nullable(uuid) IS NULL OR (build,version)=(:build,:version::nullable(text)::bigint))
  FOR UPDATE
), keys AS MATERIALIZED (
  SELECT k.terminal FROM parent h CROSS JOIN LATERAL (
    SELECT terminal FROM library.collection_title_key
    WHERE (route,collection_id,build)=(h.route,h.collection_id,h.build)
    ORDER BY terminal LIMIT 64
  ) k
), removed AS (
  DELETE FROM library.collection_title_key k USING parent h, keys x
  WHERE (k.route,k.collection_id,k.build,k.terminal)=(h.route,h.collection_id,h.build,x.terminal)
  RETURNING true
), withdrawn AS (
  UPDATE library.collection_title_index i
  SET state='drain', version=version+1, frontier=NULL, due_at=clock_timestamp()
  FROM parent h
  WHERE (i.route,i.collection_id,i.build)=(h.route,h.collection_id,h.build) AND EXISTS (SELECT 1 FROM keys)
  RETURNING true
), retired AS (
  DELETE FROM library.collection_title_index i USING parent h
  WHERE (i.route,i.collection_id,i.build)=(h.route,h.collection_id,h.build) AND NOT EXISTS (SELECT 1 FROM keys)
  RETURNING true
)
SELECT ((SELECT count(*) FROM removed) + (SELECT count(*) FROM retired))::integer AS removed LIMIT 1;
