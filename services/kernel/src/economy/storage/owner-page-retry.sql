UPDATE economy.owner_page
SET lease_id = NULL, next_run = clock_timestamp() + interval '1 second'
WHERE book_id = :book AND lane = :lane AND scope = :scope AND lease_id = :token::uuid;
