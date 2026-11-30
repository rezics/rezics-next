-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY erasure_source_record_binary_origin ON semantic.erasure_source_record
  (partition_no, account_id, role, store, record_key, (coalesce(uuid_send(source_transaction_id), ''::bytea)), source_position);

-- migrate:down transaction:false
DROP INDEX CONCURRENTLY semantic.erasure_source_record_binary_origin;
