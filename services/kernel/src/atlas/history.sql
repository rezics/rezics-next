-- Select a bounded page before joining titles. Audience reads seek through releases alone.
WITH args AS NOT MATERIALIZED (
  SELECT $1::integer AS route,$2::uuid AS atlas_id,$3::integer AS before_revision,$4::boolean AS editable
), page AS MATERIALIZED (
  SELECT route,atlas_id,revision,created_at
  FROM atlas.revision JOIN args USING (route,atlas_id)
  WHERE editable AND (before_revision IS NULL OR revision<before_revision)
  UNION ALL
  SELECT route,atlas_id,revision,released_at AS created_at
  FROM atlas.release JOIN args USING (route,atlas_id)
  WHERE NOT editable AND (before_revision IS NULL OR revision<before_revision)
  ORDER BY revision DESC LIMIT 21
)
SELECT p.revision,r.title,r.author_id,p.created_at
FROM page p JOIN atlas.revision r USING (route,atlas_id,revision)
ORDER BY p.revision DESC;
