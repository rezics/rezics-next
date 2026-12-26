-- Account fencing prevents new work under either identity. Drain dependents before
-- deleting the parent so even a popular version stays within the erasure page.
WITH mine AS MATERIALIZED (
  SELECT id FROM content.benchmark_version WHERE route=:route AND owner_id=:account ORDER BY id LIMIT 1
), authored AS MATERIALIZED (
  SELECT version_id,id FROM content.benchmark_entry WHERE author_id=:account AND NOT EXISTS (SELECT 1 FROM mine)
  ORDER BY version_id,id LIMIT 1
), ballot_page AS MATERIALIZED (
  (SELECT version_id,target_id,task,account_id FROM content.benchmark_response
   WHERE version_id=(SELECT id FROM mine) LIMIT :size::integer)
  UNION ALL
  (SELECT version_id,target_id,task,account_id FROM content.benchmark_response
   WHERE (version_id,target_id) IN (SELECT version_id,id FROM authored) LIMIT :size::integer)
  UNION ALL
  (SELECT version_id,target_id,task,account_id FROM content.benchmark_response
   WHERE account_id=:account AND NOT EXISTS (SELECT 1 FROM mine) AND NOT EXISTS (SELECT 1 FROM authored)
   LIMIT :size::integer)
), ballots AS (
  DELETE FROM content.benchmark_response r USING ballot_page b
  WHERE (r.version_id,r.target_id,r.task,r.account_id)=(b.version_id,b.target_id,b.task,b.account_id)
  RETURNING 1
), entry_page AS MATERIALIZED (
  SELECT version_id,id FROM content.benchmark_entry WHERE version_id=(SELECT id FROM mine)
  UNION ALL SELECT version_id,id FROM authored LIMIT :size::integer
), removed_entries AS (
  DELETE FROM content.benchmark_entry e USING entry_page b
  WHERE (e.version_id,e.id)=(b.version_id,b.id) AND NOT EXISTS (SELECT 1 FROM ballot_page)
  RETURNING 1
), versions AS (
  DELETE FROM content.benchmark_version WHERE id IN (SELECT id FROM mine)
    AND NOT EXISTS (SELECT 1 FROM ballot_page) AND NOT EXISTS (SELECT 1 FROM entry_page) RETURNING 1
), reports AS (
  DELETE FROM content.benchmark_report WHERE id IN (
    SELECT id FROM content.benchmark_report WHERE route=:route AND owner_id=:account
      AND NOT EXISTS (SELECT 1 FROM mine) AND NOT EXISTS (SELECT 1 FROM authored)
      AND NOT EXISTS (SELECT 1 FROM ballot_page)
    ORDER BY id LIMIT :size::integer
  ) RETURNING 1
)
SELECT ((SELECT count(*) FROM ballots)+(SELECT count(*) FROM removed_entries)+
        (SELECT count(*) FROM versions)+(SELECT count(*) FROM reports))::integer AS removed;
