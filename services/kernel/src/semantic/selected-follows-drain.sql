-- Reap one expired proof incrementally, including completed visited keys.
WITH expired AS MATERIALIZED (
  SELECT scan_id FROM semantic.follows_scan WHERE expires <= now()
  ORDER BY expires, scan_id LIMIT 1 FOR UPDATE SKIP LOCKED
), gone AS (
  DELETE FROM semantic.follows_step WHERE (scan_id, context_id, root, vertex) IN (
    SELECT scan_id, context_id, root, vertex FROM semantic.follows_step
    WHERE scan_id = (SELECT scan_id FROM expired)
    ORDER BY context_id, root, vertex LIMIT :page_size::integer
  ) RETURNING scan_id
)
DELETE FROM semantic.follows_scan WHERE scan_id = (SELECT scan_id FROM expired)
  AND (SELECT count(*) FROM gone) < :page_size::integer;
