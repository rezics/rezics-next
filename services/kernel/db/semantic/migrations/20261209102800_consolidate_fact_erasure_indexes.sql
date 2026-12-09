-- migrate:up
-- Fact erasure reads bind the logical home and retain raw route bounds for physical pruning.
DROP INDEX semantic.fact_erasure_key, semantic.fact_erasure_home_lookup;
CREATE UNIQUE INDEX fact_erasure_key ON semantic.fact ((route / 16), erasure_key, route);

-- migrate:down
DROP INDEX semantic.fact_erasure_key;
CREATE UNIQUE INDEX fact_erasure_key ON semantic.fact (route, erasure_key);
CREATE INDEX fact_erasure_home_lookup ON semantic.fact ((route / 16), erasure_key);
