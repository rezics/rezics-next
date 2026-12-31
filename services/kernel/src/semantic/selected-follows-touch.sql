-- Advance exactly the affected canonical vertices. Invalidate a stored negative path prefix
-- before another transaction can publish using it. The primary key limits fanout to one scan.
WITH changed AS (
  INSERT INTO semantic.follows_vertex AS v (vertex, revision)
  SELECT vertex, 1 FROM unnest(:vertices::uuid[]) AS vertices(vertex) ORDER BY vertex
  ON CONFLICT (vertex) DO UPDATE SET revision = v.revision + 1
  RETURNING scan_id
)
UPDATE semantic.follows_scan SET proof = NULL, expires = now()
WHERE scan_id IN (SELECT scan_id FROM changed WHERE scan_id IS NOT NULL);
