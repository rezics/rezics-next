UPDATE economy.asset_program_recipient SET expiry_cursor = false WHERE book_id = :book AND expiry_cursor;
