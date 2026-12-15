-- The repair already holds the publication point and claimed its generation.
-- Any retained forward membership, even a tombstone, keeps the ordinary install.
-- This seeks one whole-subject prefix of the primary key. The component index
-- alone cannot certify absence because it only contains present memberships.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS subject_id
), independent AS MATERIALIZED (
  SELECT i.route, i.subject_id
  FROM input i
  LEFT JOIN LATERAL (
    SELECT true AS found
    FROM semantic.subject_page_dependency d
    WHERE (d.route, d.subject_id) = (i.route, i.subject_id)
    ORDER BY d.owner_kind, d.owner_route, d.owner_key, d.component_key LIMIT 1
  ) dependency ON true
  WHERE dependency.found IS NULL
), initial AS MATERIALIZED (
  SELECT c.component_kind, c.component_key
  FROM independent i
  CROSS JOIN LATERAL semantic.subject_page_initial_changes(i.route, i.subject_id) c
)
SELECT wanted.idx
FROM independent i
CROSS JOIN jsonb_to_recordset(:absences::jsonb) AS wanted(idx integer, kind text, key text)
LEFT JOIN LATERAL (
  SELECT true AS found FROM semantic.subject_page_component c
  WHERE (c.route, c.subject_id, c.component_kind, c.component_key) =
        (i.route, i.subject_id, wanted.kind, wanted.key)
  LIMIT 1
) scalar ON true
WHERE scalar.found IS NULL AND NOT EXISTS (
  SELECT FROM initial WHERE (component_kind, component_key) = (wanted.kind, wanted.key)
);
