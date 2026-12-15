WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS id, :change_id::text AS change_id
)
INSERT INTO semantic.subject_page_change(route,subject_id,position,change_id,component_kind,component_key,before_state,after_state,effective_at,evidence)
SELECT i.route,i.id,:position::bigint,i.change_id,:kind::nullable(text),:key::nullable(text),:before::jsonb,:after::jsonb,:effective_at::nullable(timestamptz),:evidence::text
FROM input i
WHERE NOT EXISTS (
  SELECT FROM semantic.subject_page_initial_changes(i.route,i.id) c WHERE c.change_id=i.change_id
)
ON CONFLICT (route,subject_id,change_id) DO NOTHING RETURNING position::text;
