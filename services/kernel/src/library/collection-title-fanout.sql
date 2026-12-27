-- Each step pays either one matching build or one exhausted Subject.
-- A full packet retains the exact last build, even on an exact boundary.
WITH RECURSIVE walk(pos, previous, hits) AS (
  SELECT 1, :resume::nullable(uuid), 0
  UNION ALL
  SELECT w.pos + (m.build IS NULL)::integer, m.build, w.hits + (m.build IS NOT NULL)::integer
  FROM walk w LEFT JOIN LATERAL (
    SELECT build FROM library.collection_title_interest
    WHERE subject=(:ids::uuid[])[w.pos]
      AND build>=coalesce(w.previous,'00000000-0000-0000-0000-000000000000'::uuid)
      AND build IS DISTINCT FROM w.previous
    ORDER BY build LIMIT 1
  ) m ON true
  WHERE w.pos<=cardinality(:ids::uuid[]) AND w.hits<100
)
SELECT pos, previous::text AS build FROM walk
WHERE hits>0 AND previous IS NOT NULL ORDER BY hits;
