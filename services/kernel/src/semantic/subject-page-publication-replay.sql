WITH input AS NOT MATERIALIZED (SELECT :route::integer AS route, :subject_id::uuid AS id),
subject_page_source_window_replay AS MATERIALIZED (
  SELECT position FROM semantic.subject_page_change
  WHERE (route, subject_id) = (SELECT route, id FROM input) AND position > :after::bigint
  ORDER BY position LIMIT :scan_limit::integer
), ordered AS (
  SELECT position, row_number() OVER (ORDER BY position) AS ordinal FROM subject_page_source_window_replay
)
SELECT ordered.position::text AS position, change.change_id, change.component_kind, change.component_key,
       change.before_state, change.after_state, change.effective_at::text, change.evidence
FROM ordered
LEFT JOIN LATERAL (
  SELECT change_id, component_kind, component_key, before_state, after_state, effective_at, evidence
  FROM semantic.subject_page_change
  WHERE ordered.ordinal <= :limit::integer
    AND (route, subject_id, position) = ((SELECT route FROM input), (SELECT id FROM input), ordered.position)
  LIMIT 1
) change ON true
ORDER BY ordered.position;
