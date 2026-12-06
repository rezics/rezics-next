-- migrate:up
-- The primary key covers the full ordering. fact_terms covers the same non-statement rows.
DROP INDEX semantic.fact_subject_slot_order;
DROP INDEX semantic.search_fact_terms;

-- migrate:down
CREATE INDEX fact_subject_slot_order ON semantic.fact (route, subject_id, slot_id, log_seq);
CREATE INDEX search_fact_terms ON semantic.fact (route, subject_id, slot_id, log_seq) WHERE kind <> 'statement';
