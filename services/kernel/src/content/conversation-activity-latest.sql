-- Confirm exactly the most recent member of this recount. A stale candidate requires repair.
WITH latest AS MATERIALIZED (
  SELECT route, thread_id, post_id, contributed_at
  FROM content.conversation_activity_episode
  WHERE route=:route::integer AND thread_id=:thread_id::uuid
    AND included_generation=:generation::bigint AND contributed_at IS NOT NULL
  ORDER BY contributed_at DESC, post_id DESC
  LIMIT 1
)
SELECT episode.post_id,
       to_char(episode.contributed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS contributed_at
FROM latest AS episode
JOIN content.post AS post
  ON post.route=episode.route AND post.post_id=episode.post_id AND post.thread_id=episode.thread_id
JOIN content.thread AS thread
  ON thread.route=episode.route AND thread.thread_id=episode.thread_id
JOIN content.publication_policy AS board
  ON board.route = get_byte(uuid_send(thread.board_id), 10) * 256 + get_byte(uuid_send(thread.board_id), 11)
    AND board.board_id = thread.board_id
LEFT JOIN content.revision AS head
  ON head.route=post.route AND head.thread_id=post.thread_id
    AND head.post_id=post.post_id AND head.revision_id=post.head_revision_id
WHERE post.availability='available' AND post.visibility='published' AND NOT post.author_erased
  AND head.availability='available'
  AND NOT EXISTS (
    SELECT 1 FROM content.post_revision_restriction rr
    WHERE (rr.route, rr.revision_id) = (head.route, head.revision_id) AND rr.lifted_at IS NULL
  )
  AND thread.availability='available' AND thread.visibility='published'
  AND board.visibility='published';
