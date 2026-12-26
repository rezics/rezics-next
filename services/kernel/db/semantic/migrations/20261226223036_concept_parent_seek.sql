-- migrate:up
-- SKOS edges use statement slots. Seek each parent's raw edges in continuation order.
DROP INDEX semantic.search_selected_concept_broader;
CREATE INDEX search_selected_concept_broader ON semantic.search_selected
  ((body->'value'->>'content') COLLATE "C", route, subject_id, slot_id, candidate_id)
  WHERE active AND property = 'skos:broader' COLLATE "C" AND body->'value'->>'type' = 'value';

-- migrate:down
DROP INDEX semantic.search_selected_concept_broader;
CREATE INDEX search_selected_concept_broader ON semantic.search_selected
  (property, (body->'value'->>'content') COLLATE "C", route, subject_id, slot_id, candidate_id)
  WHERE active AND relation AND body->'value'->>'type' = 'value';
