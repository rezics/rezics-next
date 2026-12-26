-- This is the Subject owner's raw inventory, before Search, redirects and erasure.
WITH page AS MATERIALIZED (
  SELECT s.route, s.subject_id, s.visibility
  FROM semantic.subject s
  WHERE s.route >= :partition_no::integer * 16 AND s.route < (:partition_no::integer + 1) * 16
    AND (s.route, s.subject_id) > (:after_route::integer, :after_id::uuid)
  ORDER BY s.route, s.subject_id
  LIMIT 256
), inspected AS MATERIALIZED (
  SELECT s.route, s.subject_id,
    s.visibility = 'visible' AND r.target IS NULL AS visible,
    semantic.search_agent_erased(s.route, s.subject_id) AS erased,
    e.subject_id IS NOT NULL AS tracked
  FROM page s
  LEFT JOIN LATERAL (
    SELECT target FROM semantic.redirect
    WHERE route=s.route AND subject_id=s.subject_id
    ORDER BY sequence DESC LIMIT 1
  ) r ON true
  LEFT JOIN semantic.search_erased_visible e ON e.route=s.route AND e.subject_id=s.subject_id
)
SELECT p.epoch, p.position::text AS position, p.write_state,
  coalesce(c.canonical_count,0)::text AS inventory,
  coalesce(c.visible,0)::text AS recorded,
  coalesce(c.erased_visible,0)::text AS withheld,
  (SELECT count(*)::int FROM inspected) AS scanned,
  (SELECT count(*)::int FROM inspected WHERE visible) AS visible,
  (SELECT count(*)::int FROM inspected WHERE visible AND erased) AS erased,
  NOT EXISTS (SELECT FROM inspected WHERE tracked IS DISTINCT FROM (visible AND erased)) AS consistent,
  (SELECT route FROM page ORDER BY route DESC, subject_id DESC LIMIT 1) AS last_route,
  (SELECT subject_id::text FROM page ORDER BY route DESC, subject_id DESC LIMIT 1) AS last_id
FROM core.partition p LEFT JOIN semantic.partition_subjects c USING (partition_no)
WHERE p.partition_no=:partition_no::integer
LIMIT 1;
