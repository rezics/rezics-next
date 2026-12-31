-- Lock before the separate source read, so an admission that waits for a repair sees the
-- membership it committed. The unscanned interval belongs to the remaining repair pages.
SELECT opening.coverage_state, opening.coverage_generation::text, opening.repair_generation::text,
       opening.coverage_reply_count::text, opening.coverage_latest_post_id,
       to_char(opening.coverage_latest_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS coverage_latest_at,
       opening.coverage_thread_security_revision::text, opening.coverage_board_id,
       opening.coverage_board_security_revision::text, opening.coverage_board_generation::text,
       (opening.coverage_state='current' OR (opening.coverage_state='repairing' AND (
         post.post_id IS NULL OR
         (post.created_at,post.post_id) <= (opening.repair_after_created_at,opening.repair_after_post_id) OR
         (post.created_at,post.post_id) > (opening.repair_through_created_at,opening.repair_through_post_id)
       ))) AS adjust_now
FROM (SELECT :route::integer AS route, :post_id::uuid AS post_id) AS target
LEFT JOIN content.post AS post
  ON post.route=target.route AND post.post_id=target.post_id
LEFT JOIN content.conversation_activity_episode AS stored
  ON stored.route=target.route AND stored.post_id=target.post_id
JOIN content.conversation_activity_episode AS opening
  ON opening.route=target.route AND opening.thread_id=COALESCE(post.thread_id,stored.thread_id) AND opening.opening
FOR UPDATE OF opening;
