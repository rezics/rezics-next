WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS home, :subject_id::uuid AS id, :generation::bigint AS g
), current_components AS MATERIALIZED (
  SELECT component_kind,component_key FROM semantic.subject_page_component CROSS JOIN input i
  WHERE route=i.home AND subject_id=i.id AND generation=i.g
    AND shown AND component_kind<>'label' ORDER BY component_kind,component_key LIMIT 8
)
SELECT component_kind,component_key FROM current_components
UNION ALL
SELECT c.component_kind,c.component_key
FROM input i CROSS JOIN LATERAL semantic.subject_page_initial_changes(i.home,i.id) c
WHERE i.g=1 AND c.component_kind<>'label'
  -- Even a hidden component or a later repair generation supersedes the opening.
  AND (SELECT 1 FROM semantic.subject_page_component d
       WHERE (d.route,d.subject_id,d.component_kind,d.component_key)=
             (i.home,i.id,c.component_kind,c.component_key) LIMIT 1) IS NULL
ORDER BY component_kind,component_key LIMIT 8;
