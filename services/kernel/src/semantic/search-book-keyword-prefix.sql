SELECT book.subject_id AS subject,selected.value
FROM jsonb_to_recordset(:books::jsonb) AS book(route integer,subject_id uuid)
CROSS JOIN LATERAL (
  SELECT s.body->'value'->>'content' AS value
  FROM semantic.search_selected s
  WHERE (s.route,s.subject_id,s.property)=(book.route,book.subject_id,'schema:keywords' COLLATE "C") AND s.active
  ORDER BY s.slot_id,s.candidate_id
  LIMIT :prefix_limit::integer
) selected;
