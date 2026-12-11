-- migrate:up
-- Bulk existence reads can still check the operation without fetching the heap.
DROP INDEX semantic.fact_compact_candidate;
DROP INDEX semantic.fact_statement_identity;
CREATE INDEX fact_statement_identity
  ON semantic.fact (route, subject_id, statement_id, log_seq DESC) INCLUDE (operation)
  WHERE kind = 'statement' AND statement_id IS NOT NULL;

-- migrate:down
DROP INDEX semantic.fact_statement_identity;
CREATE INDEX fact_statement_identity
  ON semantic.fact (route, subject_id, statement_id, log_seq DESC)
  WHERE kind = 'statement' AND statement_id IS NOT NULL;
CREATE INDEX fact_compact_candidate
  ON semantic.fact (route, subject_id, statement_id, log_seq DESC)
  WHERE kind = 'statement' AND operation = 'assert' AND statement_id IS NOT NULL;
