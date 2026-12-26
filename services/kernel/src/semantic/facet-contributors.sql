-- unbound: One global property seek and its 64 range revisions must share a snapshot.
WITH revisions AS MATERIALIZED (
  SELECT coalesce(sum(r.revision),0)
    + coalesce((SELECT revision FROM semantic.facet_selection_revision
                WHERE (partition_no,property)=(0,'')),0) AS generation
  FROM generate_series(0,4032,64) homes(first_home)
  LEFT JOIN LATERAL (
    SELECT revision FROM semantic.facet_selection_revision
    WHERE (partition_no,property)=(homes.first_home,:property::text) LIMIT 1
  ) r ON TRUE
)
SELECT r.generation::text AS generation,contributor.route,contributor.subject_id::text AS subject
FROM revisions r
LEFT JOIN LATERAL (
  SELECT s.route,s.subject_id FROM semantic.search_selected s
  WHERE s.active AND s.property=:property
    AND (s.route,s.subject_id)>(:after_route::integer,:after_id::uuid)
  ORDER BY s.route,s.subject_id LIMIT 1
) contributor ON TRUE
WHERE NOT EXISTS (SELECT 1 FROM semantic.search_selection_state WHERE NOT ready)
LIMIT 1;
