UPDATE economy.asset_program_recipient SET expiry_cursor = true
WHERE book_id = :book AND asset_id = :asset AND account_id = :account::uuid;
