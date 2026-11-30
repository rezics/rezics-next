-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY public_filter_pending_mixed_enrollment ON semantic.public_filter_bootstrap(partition_no,request_key)
  WHERE request_key LIKE 'mixed-enrollment:%' AND state IN ('begun','adopted') AND coverage_publication IS NULL;

-- migrate:down transaction:false
DROP INDEX CONCURRENTLY semantic.public_filter_pending_mixed_enrollment;
