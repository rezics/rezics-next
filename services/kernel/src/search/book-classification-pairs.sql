-- Exact click validation uses search_selected_value, including the property and the original target.
SELECT r.subject_id::text AS subject, r.property, r.target, coalesce(state.ready, false) AS ready,
       hit.slot_id::text AS slot, hit.candidate_id::text AS candidate
FROM jsonb_to_recordset(:requests::jsonb) AS r(route integer, subject_id uuid, property text, target text)
LEFT JOIN semantic.search_selection_state state
  ON (state.route, state.subject_id) = (r.route, r.subject_id)
LEFT JOIN LATERAL (
  SELECT s.slot_id, s.candidate_id
  FROM semantic.search_selected s
  WHERE s.route = r.route AND s.subject_id = r.subject_id
    AND s.property = r.property COLLATE "C" AND s.active
    AND (s.body->'value'->>'content') COLLATE "C" = r.target COLLATE "C"
  ORDER BY s.slot_id, s.candidate_id
  LIMIT :per_request_limit::integer
) hit ON true
LIMIT :total_limit::integer;
