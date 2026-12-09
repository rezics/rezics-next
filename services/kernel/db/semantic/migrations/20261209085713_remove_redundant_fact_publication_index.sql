-- migrate:up
-- The descriptive cursor uses search_fact_descriptive for statements and reads current terms through term_head.
DROP INDEX semantic.fact_publication_descriptive;

-- migrate:down
CREATE INDEX fact_publication_descriptive ON semantic.fact (route, subject_id, slot_id, log_seq) WHERE NOT relation;
