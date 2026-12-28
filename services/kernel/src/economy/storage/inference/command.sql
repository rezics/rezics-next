SELECT quote_id FROM economy.inference
WHERE book_id = :book AND account_id = :account::uuid AND command_hash = ANY(:commands::text[])
LIMIT 1;
