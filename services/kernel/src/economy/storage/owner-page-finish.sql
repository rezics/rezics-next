UPDATE economy.owner_page
SET lease_id = NULL,
    next_run = CASE WHEN :more::boolean THEN clock_timestamp() ELSE clock_timestamp() + interval '10 seconds' END,
    after_instrument = :instrument::nullable(text),
    credit_asset = :asset::nullable(text),
    credit_expires_at = :expires::nullable(text)::timestamptz
WHERE book_id = :book AND lane = :lane AND scope = :scope AND lease_id = :token::uuid;
