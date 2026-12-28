WITH instant AS MATERIALIZED (SELECT date_trunc('milliseconds', clock_timestamp()) AS at)
UPDATE economy.inference AS q
SET command_hash = :command_hash, status = 'reserved', reserved_at = instant.at,
    review_at = instant.at + make_interval(secs => :seconds::integer)
FROM instant
WHERE q.book_id = :book AND q.quote_id = :quote::uuid AND q.account_id = :account::uuid
  AND q.status = 'quoted' AND q.expires_at > instant.at
RETURNING q.reserved_at, q.review_at;
