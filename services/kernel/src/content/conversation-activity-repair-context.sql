-- Capture the last public post once. Later publications beyond this tuple use normal admission.
SELECT thread.security_revision::text AS thread_security_revision,
       board.board_id, board.security_revision::text AS board_security_revision,
       COALESCE(frontier.generation, 0)::text AS board_generation,
       to_char(COALESCE(:through_created_at::nullable(timestamptz), tail.created_at) AT TIME ZONE 'UTC',
               'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS through_created_at,
       COALESCE(:through_post_id::nullable(uuid), tail.post_id) AS through_post_id
FROM content.thread AS thread
JOIN content.publication_policy AS board
  ON board.route=get_byte(uuid_send(thread.board_id), 10) * 256 + get_byte(uuid_send(thread.board_id), 11)
    AND board.board_id=thread.board_id
LEFT JOIN content.conversation_activity_board_frontier AS frontier
  ON frontier.route=board.route AND frontier.board_id=board.board_id
LEFT JOIN LATERAL (
  SELECT post.created_at, post.post_id
  FROM content.post AS post
  WHERE post.route=thread.route AND post.thread_id=thread.thread_id
    AND post.availability='available' AND post.visibility='published' AND NOT post.author_erased
    AND :through_post_id::nullable(uuid) IS NULL
  ORDER BY post.created_at DESC, post.post_id DESC
  LIMIT 1
) AS tail ON true
WHERE thread.route=:route::integer AND thread.thread_id=:thread_id::uuid;
