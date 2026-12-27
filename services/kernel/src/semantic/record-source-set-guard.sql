SELECT sealed
FROM semantic.record_source_set
WHERE partition_no=:partition::integer AND transaction_id=:transaction::uuid AND incarnation=:incarnation::uuid
 AND sealed AND native_xid=pg_current_xact_id()::text;
