INSERT INTO commerce.test_book_giveaway
    (book_id,giveaway_id,approval,review,terms,copies,starts_at,ends_at)
SELECT :book::text,:id::text,:approval::text,:review::text,:terms::text,:copies::integer,
       :starts::text::timestamptz,:ends::text::timestamptz
WHERE :starts::text::timestamptz>clock_timestamp()
ON CONFLICT DO NOTHING;
