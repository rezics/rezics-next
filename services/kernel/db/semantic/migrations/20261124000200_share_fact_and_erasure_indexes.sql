-- migrate:up
-- The full ordered paths are their primary keys. The partial term path is
-- search_fact_terms, including its original predicate and column order.
DROP INDEX semantic.erasure_inbox_source_page, semantic.fact_subject_slot_order, semantic.fact_terms;

-- migrate:down
CREATE INDEX erasure_inbox_source_page
  ON semantic.erasure_inbox (route, account_id, source_partition, store, record_key, role, delivery_position);
CREATE INDEX fact_subject_slot_order ON semantic.fact (route, subject_id, slot_id, log_seq);
CREATE INDEX fact_terms ON semantic.fact (route, subject_id, slot_id, log_seq) WHERE kind <> 'statement';
