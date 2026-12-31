SELECT account_id::text AS "afterAccount" FROM economy.asset_program_recipient
WHERE book_id = :book AND asset_id = :asset AND expiry_cursor LIMIT 1;
