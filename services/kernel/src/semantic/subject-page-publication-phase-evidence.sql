-- Include the charged candidate's slot address. A second join on candidate_id can
-- otherwise scan an entire proposal history after selecting a bounded page.
WITH subject_page_source_window_evidence AS MATERIALIZED (
  SELECT candidate_id, relation, property, slot_id
  FROM semantic.candidate
  WHERE route = :route::integer AND subject_id = :subject_id::uuid
    AND candidate_id > :after_id::uuid
  ORDER BY candidate_id
  LIMIT :limit::integer
)
SELECT w.candidate_id::text, w.relation, w.property, w.slot_id::text
FROM subject_page_source_window_evidence w
ORDER BY w.candidate_id;
