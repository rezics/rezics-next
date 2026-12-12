-- Select a bounded page before joining titles. Audience reads seek through releases alone.
WITH page AS MATERIALIZED (
  SELECT revision,created_at FROM atlas.revision
  WHERE $4::boolean AND route=$1 AND atlas_id=$2 AND ($3::integer IS NULL OR revision<$3)
  UNION ALL
  SELECT revision,released_at AS created_at FROM atlas.release
  WHERE NOT $4::boolean AND route=$1 AND atlas_id=$2 AND ($3::integer IS NULL OR revision<$3)
  ORDER BY revision DESC LIMIT 21
)
SELECT p.revision,r.title,r.author_id,p.created_at
FROM page p JOIN atlas.revision r
  ON r.route=$1 AND r.atlas_id=$2 AND r.revision=p.revision
ORDER BY p.revision DESC;
