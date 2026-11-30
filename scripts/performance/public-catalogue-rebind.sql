-- Bind each original title to its acknowledged external key on one current native observation.
WITH wanted AS (
  SELECT ord, v->>'source' AS source, v->>'external_id' AS external_id,
         (v->>'ack_id')::uuid AS ack_id, v->>'text' AS title
  FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS t(v, ord)
), routed AS (
  SELECT w.*, get_byte(uuid_send(ack_id), 10) * 256 + get_byte(uuid_send(ack_id), 11) AS route
  FROM wanted w
)
SELECT json_build_object(
  'database', current_database(), 'snapshot', pg_current_snapshot()::text,
  'rows', json_agg(json_build_object(
    'ordinal', w.ord, 'source', w.source, 'external_id', w.external_id, 'ack_id', w.ack_id,
    'claimed_id', c.subject_id, 'id', s.subject_id, 'kind', s.type, 'visibility', s.visibility,
    'title', w.title, 'has_label', EXISTS (
      SELECT 1 FROM semantic.current_term_fact t
      WHERE (t.route, t.subject_id) = (w.route, s.subject_id)
        AND t.kind = 'label' AND t.operation <> 'retract' AND t.body = to_jsonb(w.title)
    ), 'redirected', EXISTS (
      SELECT 1 FROM semantic.redirect d
      WHERE (d.route, d.subject_id) = (w.route, s.subject_id) AND d.target IS NOT NULL
    )
  ) ORDER BY w.ord)
)
FROM routed w
LEFT JOIN semantic.external_claim c ON (c.route, c.source, c.external_id) = (w.route, w.source, w.external_id)
LEFT JOIN semantic.search_subject s ON (s.route, s.subject_id) = (w.route, c.subject_id);
