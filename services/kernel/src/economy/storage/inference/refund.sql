UPDATE economy.inference_daily
SET committed = committed - :remainder::text::bigint
WHERE book_id = :book AND account_id = :account::uuid AND asset_id = :asset AND reserved_day = :day::text::date;
