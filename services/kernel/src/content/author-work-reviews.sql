-- The private work lookup includes published and protected candidates. readThread decides disclosure.
SELECT thread_id AS id, publication_place_id AS "placeId", created_at AS "createdAt",
       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "cursorAt"
FROM content.thread
WHERE route = :route::integer AND author_account_id = :author_id::uuid AND review_subject_id = :subject_id::uuid
  AND kind = 'review' AND review_live AND availability = 'available' AND visibility <> 'taken_down';
