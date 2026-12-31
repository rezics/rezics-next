-- Retain only locators. Opening, exact approval and audience eligibility are reader decisions.
SELECT classification_revision, classification_choices,
       to_char(published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published_at
FROM content.thread
WHERE route = :route::integer AND thread_id = :thread_id::uuid
  AND kind = 'discussion' AND NOT video_comment AND board_id = :board_id::uuid AND publication_place_id = :realm_id::uuid
  AND visibility = 'published' AND availability = 'available'
LIMIT 1 FOR SHARE;
