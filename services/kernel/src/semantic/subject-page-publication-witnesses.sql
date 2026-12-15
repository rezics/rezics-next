WITH current_components AS MATERIALIZED (
  SELECT component_kind,component_key FROM semantic.subject_page_component
  WHERE route=:route::integer AND subject_id=:subject_id::uuid AND generation=:generation::bigint
    AND shown AND component_kind<>'label' ORDER BY component_kind,component_key LIMIT 8
)
SELECT component_kind,component_key FROM current_components
UNION ALL
SELECT c.component_kind,c.component_key
FROM semantic.subject_page_initial_changes(:route::integer,:subject_id::uuid) c
WHERE :generation::bigint=1 AND c.component_kind<>'label'
  -- Even a hidden component or a later repair generation supersedes the opening.
  AND (SELECT 1 FROM semantic.subject_page_component d
       WHERE (d.route,d.subject_id,d.component_kind,d.component_key)=
             (:route::integer,:subject_id::uuid,c.component_kind,c.component_key) LIMIT 1) IS NULL
ORDER BY component_kind,component_key LIMIT 8;
