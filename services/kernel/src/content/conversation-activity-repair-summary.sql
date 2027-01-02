UPDATE content.conversation_activity_episode AS opening
SET coverage_state = CASE WHEN page.more THEN 'repairing'
                          WHEN latest.post_id IS NULL THEN 'unrecoverable' ELSE 'current' END,
    coverage_epoch = CASE WHEN latest.post_id IS NOT NULL
      AND (opening.coverage_epoch, opening.coverage_position, opening.coverage_event_seq)
        < (:source_epoch::integer, :source_position::bigint, 1000)
      THEN :source_epoch::integer ELSE opening.coverage_epoch END,
    coverage_position = CASE WHEN latest.post_id IS NOT NULL
      AND (opening.coverage_epoch, opening.coverage_position, opening.coverage_event_seq)
        < (:source_epoch::integer, :source_position::bigint, 1000)
      THEN :source_position::bigint ELSE opening.coverage_position END,
    coverage_event_seq = CASE WHEN latest.post_id IS NOT NULL
      AND (opening.coverage_epoch, opening.coverage_position, opening.coverage_event_seq)
        < (:source_epoch::integer, :source_position::bigint, 1000)
      THEN 1000 ELSE opening.coverage_event_seq END,
    coverage_reply_count = :reply_count::bigint,
    coverage_latest_at = latest.contributed_at,
    coverage_latest_post_id = latest.post_id,
    coverage_thread_security_revision = :thread_revision::bigint,
    coverage_board_id = :board_id::uuid,
    coverage_board_security_revision = :board_revision::bigint,
    coverage_board_generation = :board_generation::bigint,
    repair_generation = CASE WHEN page.more OR latest.post_id IS NOT NULL THEN page.generation END,
    repair_after_created_at = CASE WHEN page.more THEN :after_created_at::nullable(timestamptz) END,
    repair_after_post_id = CASE WHEN page.more THEN :after_post_id::nullable(uuid) END,
    repair_source_epoch = CASE WHEN page.more THEN :source_epoch::integer END,
    repair_source_position = CASE WHEN page.more THEN :source_position::bigint END,
    repair_through_created_at = CASE WHEN page.more THEN :through_created_at::timestamptz END,
    repair_through_post_id = CASE WHEN page.more THEN :through_post_id::uuid END,
    repair_pending_since = CASE WHEN page.more THEN COALESCE(opening.repair_pending_since, transaction_timestamp()) END
FROM (
  SELECT :route::integer AS route, :thread_id::uuid AS thread_id, :generation::bigint AS generation, :more::boolean AS more
) AS page
-- One generation index seek. Any missing time sorts first and blocks publication.
-- Keep the null check outside LIMIT so it cannot skip an unresolved member.
LEFT JOIN LATERAL (
  SELECT episode.post_id, episode.contributed_at
  FROM content.conversation_activity_episode AS episode
  WHERE NOT page.more AND episode.route=page.route AND episode.thread_id=page.thread_id
    AND episode.included_generation=page.generation
  ORDER BY episode.contributed_at DESC NULLS FIRST, episode.post_id DESC
  LIMIT 1
) AS latest ON latest.contributed_at IS NOT NULL
WHERE opening.route=page.route AND opening.post_id=:opening_id::uuid
  AND opening.coverage_generation=page.generation
RETURNING opening.coverage_state;
