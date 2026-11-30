-- One opt-in PostgreSQL diagnostic cut. No payloads, query text or new privileges.
WITH db AS (SELECT oid FROM pg_database WHERE datname = current_database()),
activity AS MATERIALIZED (
  SELECT pid, CASE WHEN application_name IN ('capacity-http', 'capacity-worker') THEN application_name
                   WHEN application_name IS NOT NULL AND application_name <> '' THEN 'other' END AS app,
         backend_start, xact_start, query_id::text, state, wait_event_type, wait_event
  FROM pg_stat_activity WHERE datid = (SELECT oid FROM db) AND pid <> pg_backend_pid()
), locks AS MATERIALIZED (
  SELECT pid, locktype, mode, granted, waitstart, database, relation, page, tuple, virtualxid,
         transactionid::text, classid, objid, objsubid
  FROM pg_locks WHERE pid IS NOT NULL
), roots AS MATERIALIZED (
  SELECT l.pid FROM locks l JOIN activity a USING (pid)
  WHERE a.app = 'capacity-http' AND NOT l.granted AND l.locktype = 'advisory' AND l.mode = 'ExclusiveLock'
    AND l.database = (SELECT oid FROM db) AND l.classid = 1381646688 AND l.objid::bigint BETWEEN 0 AND 63
    AND l.objsubid = 2 ORDER BY l.pid LIMIT 9
), first_edges AS MATERIALIZED (
  SELECT r.pid, pg_blocking_pids(r.pid) AS blockers FROM (SELECT pid FROM roots ORDER BY pid LIMIT 8) r
), holders AS MATERIALIZED (
  SELECT DISTINCT p.pid FROM first_edges e CROSS JOIN LATERAL unnest(e.blockers[1:8]) p(pid) WHERE p.pid > 0
), second_edges AS MATERIALIZED (
  SELECT pid, pg_blocking_pids(pid) AS blockers FROM holders
), edges AS MATERIALIZED (
  SELECT 1 AS depth, * FROM first_edges UNION ALL SELECT 2, * FROM second_edges
), members AS (
  SELECT pid FROM edges UNION SELECT unnest(blockers[1:8]) FROM edges
), tags AS MATERIALIZED (
  SELECT l.*, jsonb_strip_nulls(jsonb_build_object('type', locktype, 'database', database::text,
    'relation', relation::text, 'page', page, 'tuple', tuple, 'vxid', virtualxid, 'xid', transactionid,
    'classid', classid::text, 'objid', objid::text, 'objsubid', objsubid)) AS tag
  FROM locks l WHERE pid IN (SELECT pid FROM members)
), relevant AS (
  SELECT l.pid, l.mode, l.granted, l.waitstart, l.tag,
         CASE WHEN l.database = (SELECT oid FROM db) AND l.relation IS NOT NULL THEN l.relation::regclass::text END AS relation_name
  FROM tags l WHERE EXISTS (SELECT FROM tags w WHERE NOT w.granted AND w.tag = l.tag AND w.pid IN (SELECT pid FROM edges))
), observation AS MATERIALIZED (
  SELECT jsonb_build_object('database', (SELECT oid::text FROM db), 'start', statement_timestamp(),
    'truncated', (SELECT count(*) > 8 FROM roots) OR EXISTS (SELECT FROM edges WHERE cardinality(blockers) > 8),
    'edges', COALESCE((SELECT jsonb_agg(jsonb_build_object('depth', depth, 'pid', pid, 'blockers', blockers[1:8]) ORDER BY depth, pid) FROM edges), '[]'),
    'activity', COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY pid) FROM activity a WHERE pid IN (SELECT pid FROM members)), '[]'),
    'locks', COALESCE((SELECT jsonb_agg(to_jsonb(l) ORDER BY pid, mode) FROM relevant l), '[]')) AS body
)
SELECT body || jsonb_build_object('end', clock_timestamp()) FROM observation;
