-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY public_filter_mixed_unrestricted_kind_domain ON semantic.public_filter_read_definition
  (partition_no,source_id,configuration,release_digest,md5(semantic.public_filter_mixed_kind_domain(capture,true)::text),read_definition)
  WHERE '["domain","accounts"]'=ANY(coverage_keys) AND semantic.public_filter_mixed_kind_domain(capture,true) IS NOT NULL;

-- migrate:down transaction:false
DROP INDEX CONCURRENTLY semantic.public_filter_mixed_unrestricted_kind_domain;
