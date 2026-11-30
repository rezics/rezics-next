-- migrate:up transaction:false
DROP INDEX CONCURRENTLY semantic.erasure_source_record_origin;

-- migrate:down transaction:false
CREATE INDEX CONCURRENTLY erasure_source_record_origin ON semantic.erasure_source_record
  (partition_no, account_id, role, store, record_key, (coalesce(source_transaction_id::text, '')), source_position);
