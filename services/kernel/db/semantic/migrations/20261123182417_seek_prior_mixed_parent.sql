-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY public_filter_prior_mixed_parent ON semantic.public_filter_bootstrap USING btree (partition_no, read_definition, coverage_publication) WHERE ((snapshot_kind = 'pit'::text) AND (coverage_publication IS NOT NULL));

-- migrate:down transaction:false
DROP INDEX CONCURRENTLY semantic.public_filter_prior_mixed_parent;
