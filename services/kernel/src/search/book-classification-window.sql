-- search_selected_page seeks one active (route, subject, property, slot, candidate) range per input.
-- Preserve raw rejected keys and an explicit empty row for an unready or exhausted range.
SELECT r.subject_id::text AS subject, r.property, coalesce(state.ready, false) AS ready,
       hit.slot_id::text AS slot, hit.candidate_id::text AS candidate, hit.target
FROM jsonb_to_recordset(:requests::jsonb) AS r(
  route integer, subject_id uuid, property text, after_slot uuid, after_candidate uuid
)
LEFT JOIN semantic.search_selection_state state
  ON (state.route, state.subject_id) = (r.route, r.subject_id)
LEFT JOIN LATERAL (
  SELECT s.slot_id, s.candidate_id,
         CASE WHEN s.body->'value'->>'type' = 'value'
                   AND length(s.body->'value'->>'content') = 36
              THEN s.body->'value'->>'content' END AS target
  FROM semantic.search_selected s
  WHERE s.route = r.route AND s.subject_id = r.subject_id
    AND s.property = r.property COLLATE "C" AND s.active
    AND (s.slot_id, s.candidate_id) > (r.after_slot, r.after_candidate)
  ORDER BY s.slot_id, s.candidate_id
  LIMIT :window_size::integer
) hit ON true
ORDER BY r.subject_id, r.property COLLATE "C", hit.slot_id, hit.candidate_id;
