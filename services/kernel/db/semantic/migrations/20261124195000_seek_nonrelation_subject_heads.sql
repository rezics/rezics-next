-- migrate:up
-- The general active index also contains relation heads. Give the nonrelation
-- lookup its own subject key so it can seek directly to the admitted rows.
CREATE INDEX search_selected_nonrelation_subject ON semantic.search_selected
  ((CASE WHEN relation IS FALSE THEN subject_id END), route, property, slot_id, candidate_id)
  WHERE active AND relation IS FALSE;
DROP INDEX semantic.search_selected_nonrelation_page;
ALTER INDEX semantic.search_selected_nonrelation_subject RENAME TO search_selected_nonrelation_page;

-- migrate:down
CREATE INDEX search_selected_nonrelation_route ON semantic.search_selected
  (route, subject_id, property, slot_id, candidate_id) WHERE active AND relation IS FALSE;
DROP INDEX semantic.search_selected_nonrelation_page;
ALTER INDEX semantic.search_selected_nonrelation_route RENAME TO search_selected_nonrelation_page;
