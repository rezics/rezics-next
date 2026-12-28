UPDATE economy.inference SET status = 'uncertain', review_at = least(review_at, date_trunc('milliseconds', statement_timestamp()))
WHERE book_id = :book AND quote_id = :quote::uuid AND status = 'reserved';
