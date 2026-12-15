-- One immutable opening, then the ordinary ordered index seek for only the remaining keys.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS id, :after::bigint AS cursor_pos,
         :scan_limit::integer AS scan_size, :limit::integer AS page_size
),
point AS MATERIALIZED (
  SELECT initial_changes,initial_effective_at FROM semantic.subject_page_publication
  WHERE (SELECT cursor_pos FROM input) < 8 AND (route,subject_id)=(SELECT route,id FROM input) AND initial_changes IS NOT NULL
), subject_page_source_window_opening AS MATERIALIZED (
  SELECT ordinal::bigint AS position
  FROM point CROSS JOIN LATERAL generate_series(1,jsonb_array_length(initial_changes)) AS slots(ordinal)
  WHERE ordinal > (SELECT cursor_pos FROM input)
  ORDER BY position LIMIT (SELECT scan_size FROM input)
), subject_page_source_window_replay AS MATERIALIZED (
  SELECT position FROM semantic.subject_page_change
  WHERE (route, subject_id) = (SELECT route, id FROM input) AND position > (SELECT cursor_pos FROM input)
  ORDER BY position LIMIT ((SELECT scan_size FROM input) - (SELECT count(*) FROM subject_page_source_window_opening))
), ordered AS (
  SELECT position, row_number() OVER (ORDER BY position) AS ordinal FROM (
    SELECT position FROM subject_page_source_window_opening
    UNION ALL
    SELECT position FROM subject_page_source_window_replay
  ) keys
)
SELECT ordered.position::text AS position, change.change_id, change.component_kind, change.component_key,
       change.before_state, change.after_state, change.effective_at::text, change.evidence
FROM ordered
LEFT JOIN LATERAL (
  SELECT item->>'change_id' AS change_id, item->>'kind' AS component_kind, item->>'key' AS component_key,
         '{"shown":false,"digest":null}'::jsonb AS before_state,
         jsonb_build_object('shown',true,'digest',item->>'digest') AS after_state,
         initial_effective_at AS effective_at, 'known'::text AS evidence
  FROM point CROSS JOIN LATERAL (SELECT initial_changes->(ordered.position::integer-1) AS item) entry
  WHERE ordered.ordinal <= (SELECT page_size FROM input) AND ordered.position BETWEEN 1 AND jsonb_array_length(initial_changes)
  UNION ALL
  SELECT change_id, component_kind, component_key, before_state, after_state, effective_at, evidence
  FROM semantic.subject_page_change
  WHERE ordered.ordinal <= (SELECT page_size FROM input)
    AND (route, subject_id, position) = ((SELECT route FROM input), (SELECT id FROM input), ordered.position)
  LIMIT 1
) change ON true
ORDER BY ordered.position;
