-- migrate:up
-- A moderator spans owners. Cross-property inverse pages omit the within-property order key.
CREATE INDEX statement_disclosure_all_inbound ON semantic.statement_disclosure USING btree (target_id, property, source_order_key, subject_id, candidate_id) WHERE (NOT disclosed);
CREATE INDEX statement_disclosure_all_outbound ON semantic.statement_disclosure USING btree (subject_id, property, target_order_key, target_id, candidate_id) WHERE (NOT disclosed);
CREATE INDEX statement_disclosure_cross ON semantic.statement_disclosure USING btree (target_id, account_id, property, subject_id, candidate_id) WHERE (NOT disclosed);
CREATE INDEX statement_disclosure_cross_all ON semantic.statement_disclosure USING btree (target_id, property, subject_id, candidate_id) WHERE (NOT disclosed);

-- migrate:down
DROP INDEX semantic.statement_disclosure_cross_all;
DROP INDEX semantic.statement_disclosure_cross;
DROP INDEX semantic.statement_disclosure_all_outbound;
DROP INDEX semantic.statement_disclosure_all_inbound;
