-- Pick the cohort from public source records before issuing any search.
WITH sampled AS MATERIALIZED (
  SELECT s.route, s.subject_id, s.type, md5(s.subject_id::text || 'rezics-public-2026-11-24') AS draw
  FROM semantic.search_subject AS s
  WHERE s.visibility = 'visible'
  ORDER BY draw, s.subject_id
  LIMIT 256
), subjects AS (
  SELECT s.subject_id AS id, s.type AS kind, label.title AS text, s.draw
  FROM sampled AS s
  CROSS JOIN LATERAL (
    SELECT t.body #>> '{}' AS title
    FROM semantic.current_term_fact AS t
    WHERE (t.route, t.subject_id) = (s.route, s.subject_id)
      AND t.kind = 'label' AND t.operation <> 'retract'
      AND jsonb_typeof(t.body) = 'string' AND length(t.body #>> '{}') > 0
    ORDER BY (t.language = 'en') DESC, (t.language = 'zh-Hant') DESC, t.language, t.slot_id
    LIMIT 1
  ) AS label
  WHERE NOT EXISTS (
    SELECT 1 FROM semantic.redirect AS d
    WHERE (d.route, d.subject_id) = (s.route, s.subject_id) AND d.target IS NOT NULL
  )
  ORDER BY s.draw, s.subject_id
  LIMIT 72
)
SELECT json_build_object('subjects', COALESCE(
  json_agg(json_build_object('id', id, 'kind', kind, 'text', text) ORDER BY draw, id), '[]'::json
))
FROM subjects;
