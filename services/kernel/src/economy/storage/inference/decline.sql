UPDATE economy.inference
SET status = :status, command_hash = :command_hash, cost = 0, resolved_at = clock_timestamp()
WHERE book_id = :book AND quote_id = :quote::uuid AND account_id = :account::uuid AND status = 'quoted';
