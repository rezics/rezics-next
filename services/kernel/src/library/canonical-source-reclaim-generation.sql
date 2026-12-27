-- The locked detached generation is no longer eligible for repair or publication.
-- A retained head can be detached only after a different registration owns the Source.
WITH closed AS (
  UPDATE library.canonical_source_generation
  SET state='abandoned',version=version+1
  WHERE route=:route::integer AND collection_id=:collection_id::uuid
    AND generation=:generation::uuid AND version=:version::text::bigint
    AND basis->>'sourceFence'=:fence::text
  RETURNING route,collection_id,generation
), detached AS (
  DELETE FROM library.canonical_source_head h USING closed c
  WHERE (h.route,h.collection_id,h.generation)=(c.route,c.collection_id,c.generation)
  RETURNING h.generation
), keys AS MATERIALIZED (
  SELECT canonical_subject_id,stored_subject_id,driver,fact_id
  FROM library.canonical_source_reference
  WHERE (route,collection_id,generation)=(:route,:collection_id,:generation)
  ORDER BY canonical_subject_id,stored_subject_id,driver,fact_id LIMIT 100
), removed AS (
  DELETE FROM library.canonical_source_reference r USING keys k, closed c
  WHERE (r.route,r.collection_id,r.generation)=(c.route,c.collection_id,c.generation)
    AND (r.canonical_subject_id,r.stored_subject_id,r.driver,r.fact_id)
       =(k.canonical_subject_id,k.stored_subject_id,k.driver,k.fact_id)
  RETURNING true
)
SELECT EXISTS(SELECT 1 FROM closed) AS closed, EXISTS(SELECT 1 FROM detached) AS detached,
       (SELECT count(*)::integer FROM removed) AS removed LIMIT 1;
