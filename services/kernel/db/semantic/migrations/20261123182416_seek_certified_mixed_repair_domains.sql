-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY public_filter_mixed_repair_domain ON semantic.public_filter_read_definition USING btree (partition_no, source_id, configuration, release_digest, md5(((mixed_repair_domain -> 'kinds'::text))::text), read_definition) WHERE (('["domain","accounts"]'::text = ANY (coverage_keys)) AND (mixed_repair_domain IS NOT NULL));

-- migrate:down transaction:false
DROP INDEX CONCURRENTLY semantic.public_filter_mixed_repair_domain;
