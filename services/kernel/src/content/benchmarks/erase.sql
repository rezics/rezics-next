WITH mine AS MATERIALIZED (
  SELECT id FROM content.benchmark_version WHERE route=:route AND owner_id=:account ORDER BY id LIMIT 1
), ballots AS (
  DELETE FROM content.benchmark_response r USING (
    SELECT version_id,target_id,task FROM content.benchmark_response
    WHERE account_id=:account ORDER BY version_id,target_id,task LIMIT :size::integer
  ) batch WHERE r.account_id=:account AND (r.version_id,r.target_id,r.task)=(batch.version_id,batch.target_id,batch.task)
  RETURNING 1
), authored AS (
  DELETE FROM content.benchmark_entry e USING (
    SELECT version_id,id FROM content.benchmark_entry WHERE author_id=:account AND version_id NOT IN (SELECT id FROM mine)
    ORDER BY version_id,id LIMIT :size::integer
  ) batch WHERE (e.version_id,e.id)=(batch.version_id,batch.id)
  RETURNING e.version_id,e.id
), versions AS (
  DELETE FROM content.benchmark_version WHERE id IN (SELECT id FROM mine) RETURNING 1
)
SELECT ((SELECT count(*) FROM ballots)+(SELECT count(*) FROM authored)+(SELECT count(*) FROM versions))::integer AS removed;
