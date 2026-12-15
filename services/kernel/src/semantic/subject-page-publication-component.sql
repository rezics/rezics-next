WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS id, :kind::text AS kind,
         :key::text AS key, :position::bigint AS pos
)
INSERT INTO semantic.subject_page_component(route,subject_id,component_kind,component_key,generation,shown,digest,effective_at,evidence,last_change_position,source_version)
SELECT i.route,i.id,i.kind,i.key,:generation::bigint,:shown::boolean,:digest::nullable(text),
  GREATEST(c.effective_at,:effective_at::nullable(timestamptz)),
  CASE WHEN c.position IS NULL THEN :evidence::text ELSE 'known' END,i.pos,
  CASE WHEN c.position IS NULL THEN 1 ELSE 2 END
FROM input i
LEFT JOIN LATERAL semantic.subject_page_initial_changes(i.route,i.id) c
  ON (c.component_kind,c.component_key)=(i.kind,i.key)
WHERE c.position IS NULL OR c.position<=i.pos
ON CONFLICT (route,subject_id,component_kind,component_key) DO UPDATE SET generation=EXCLUDED.generation,
shown=EXCLUDED.shown,digest=EXCLUDED.digest,effective_at=GREATEST(subject_page_component.effective_at,EXCLUDED.effective_at),
evidence=CASE WHEN subject_page_component.effective_at IS NOT NULL OR EXCLUDED.effective_at IS NOT NULL THEN 'known' ELSE 'missing' END,
last_change_position=EXCLUDED.last_change_position,source_version=subject_page_component.source_version+1
WHERE subject_page_component.last_change_position <= EXCLUDED.last_change_position
RETURNING source_version::text;
