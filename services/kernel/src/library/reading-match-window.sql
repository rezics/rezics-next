-- Seek only active choices. Bound the candidate set before any profile or visibility work.
SELECT account_id AS "accountId", listing_id AS "listingId", revision::text AS revision
FROM library.reading_match
WHERE subject_id = :subject_id::uuid AND seeking AND listing_id > :after::uuid
  AND account_id <> :viewer::uuid
ORDER BY listing_id LIMIT 21;
