SELECT board_id, recorded_transaction_id, created_at::text,
       xmin = pg_current_xact_id_if_assigned()::xid AS inserted_here
FROM content.publication_policy
WHERE route = :route::integer AND board_id = :id::uuid;
