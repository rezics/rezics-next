SELECT thread_id AS "threadId", published_at AS "publishedAt",
       to_char(published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "cursorTime"
FROM content.publication_policy_thread
WHERE route = :route::integer AND board_id = :board_id::uuid AND published_at IS NOT NULL;
