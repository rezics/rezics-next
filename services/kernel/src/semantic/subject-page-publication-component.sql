INSERT INTO semantic.subject_page_component(route,subject_id,component_kind,component_key,generation,shown,digest,effective_at,evidence,last_change_position,source_version)
SELECT :route::integer,:subject_id::uuid,:kind::text,:key::text,:generation::bigint,:shown::boolean,:digest::nullable(text),
  GREATEST(c.effective_at,:effective_at::nullable(timestamptz)),
  CASE WHEN c.position IS NULL THEN :evidence::text ELSE 'known' END,:position::bigint,
  CASE WHEN c.position IS NULL THEN 1 ELSE 2 END
FROM (VALUES (1)) AS input(dummy)
LEFT JOIN semantic.subject_page_initial_changes(:route::integer,:subject_id::uuid) c
  ON (c.component_kind,c.component_key)=(:kind::text,:key::text)
WHERE c.position IS NULL OR c.position<=:position::bigint
ON CONFLICT (route,subject_id,component_kind,component_key) DO UPDATE SET generation=EXCLUDED.generation,
shown=EXCLUDED.shown,digest=EXCLUDED.digest,effective_at=GREATEST(subject_page_component.effective_at,EXCLUDED.effective_at),
evidence=CASE WHEN subject_page_component.effective_at IS NOT NULL OR EXCLUDED.effective_at IS NOT NULL THEN 'known' ELSE 'missing' END,
last_change_position=EXCLUDED.last_change_position,source_version=subject_page_component.source_version+1
WHERE subject_page_component.last_change_position <= EXCLUDED.last_change_position
RETURNING source_version::text;
