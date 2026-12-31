SELECT thread_id, title, author_account_id, board_id, publication_place_id, first_post_id, kind, review_subject_id, discussion_subject_id, visibility, availability,
       security_revision::text, created_at::text, interactive_pilot, recorded_transaction_id, question, video_comment, published_by_delegate,
       to_char(published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published_at,
       xmin::text = pg_current_xact_id_if_assigned()::text AS inserted_here
FROM content.thread
WHERE route = :route::integer AND thread_id = :id::uuid;
