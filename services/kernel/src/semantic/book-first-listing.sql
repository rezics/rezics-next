SELECT s.subject_id::text AS original, s.first_book_listing_transaction_id::text AS transaction_id,
       to_char(uuid_extract_timestamp(s.first_book_listing_transaction_id) AT TIME ZONE 'UTC',
               'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS listed_at
FROM unnest(:routes::integer[], :ids::uuid[]) AS requested(route, id)
JOIN LATERAL (
  SELECT subject_id, first_book_listing_transaction_id
  FROM semantic.subject
  WHERE (route, subject_id) = (requested.route, requested.id)
    AND type = 'schema:Book' AND visibility = 'visible'
    AND first_book_listing_transaction_id IS NOT NULL
  LIMIT 1
) s ON true;
