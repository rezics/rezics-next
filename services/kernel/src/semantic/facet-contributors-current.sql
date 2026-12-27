-- The retained generation binds the original contributor walk. Recheck all
-- changes, including those behind the terminal key, in this same snapshot.
SELECT CASE
  WHEN seal.generation IS NULL OR EXISTS (SELECT 1 FROM semantic.search_selection_state WHERE NOT ready)
    THEN 'unready'
  WHEN seal.generation::text<>:generation::text
    OR seal.reset_revision<>coalesce((SELECT revision FROM semantic.facet_selection_revision
      WHERE (partition_no,property)=(0,'')),0)
    OR EXISTS (SELECT 1 FROM semantic.facet_selection_revision
      WHERE property=:property::text AND sealed_revision<>revision)
    OR EXISTS (SELECT 1 FROM semantic.search_selected s
      WHERE s.active AND s.property=:property
        AND (s.route,s.subject_id)>(:after_route::integer,:after_id::uuid))
    THEN 'changed'
  ELSE 'current'
END AS status
FROM (SELECT 1) anchor
LEFT JOIN semantic.facet_selection_seal seal ON (seal.partition_no,seal.property)=(0,:property)
LIMIT 1;
