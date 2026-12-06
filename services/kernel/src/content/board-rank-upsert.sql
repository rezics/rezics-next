WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :board_id::uuid AS board_id, :thread_id::uuid AS thread_id,
         :created_at::timestamptz AS created_at, :activity_at::timestamptz AS activity_at,
         :published_at::timestamptz AS published_at, :question::boolean AS question,
         :source_epoch::integer AS source_epoch, :source_position::bigint AS source_position,
         :source_revision_id::uuid AS source_revision_id
)
INSERT INTO content.publication_policy_thread
  (route, board_id, thread_id, created_at, last_activity_at, score, active_rank, hot_rank, rank_refreshed_at,
   source_epoch, source_position, source_revision_id, published_at, question)
SELECT route, board_id, thread_id, created_at, activity_at, 0,
       content.board_thread_active_rank(0, activity_at, statement_timestamp()),
       content.board_thread_active_rank(0, created_at, statement_timestamp()),
       statement_timestamp(), source_epoch, source_position, source_revision_id, published_at, question
FROM input
ON CONFLICT (route, board_id, thread_id) DO UPDATE
SET source_epoch = GREATEST(publication_policy_thread.source_epoch, EXCLUDED.source_epoch),
    source_position = CASE WHEN publication_policy_thread.source_epoch > EXCLUDED.source_epoch
      THEN publication_policy_thread.source_position
      WHEN publication_policy_thread.source_epoch < EXCLUDED.source_epoch THEN EXCLUDED.source_position
      ELSE GREATEST(publication_policy_thread.source_position, EXCLUDED.source_position) END,
    source_revision_id = CASE WHEN (publication_policy_thread.source_epoch, publication_policy_thread.source_position)
      < (EXCLUDED.source_epoch, EXCLUDED.source_position)
      THEN EXCLUDED.source_revision_id ELSE publication_policy_thread.source_revision_id END,
    last_activity_at = GREATEST(publication_policy_thread.last_activity_at, EXCLUDED.last_activity_at),
    active_rank = content.board_thread_active_rank(
      publication_policy_thread.score,
      GREATEST(publication_policy_thread.last_activity_at, EXCLUDED.last_activity_at),
      statement_timestamp()
    ),
    hot_rank = content.board_thread_active_rank(publication_policy_thread.score, publication_policy_thread.created_at, statement_timestamp()),
    rank_refreshed_at = statement_timestamp(),
    published_at = COALESCE(publication_policy_thread.published_at, EXCLUDED.published_at),
    question = publication_policy_thread.question OR EXCLUDED.question
WHERE (publication_policy_thread.source_epoch, publication_policy_thread.source_position)
    < (EXCLUDED.source_epoch, EXCLUDED.source_position)
   OR publication_policy_thread.last_activity_at < EXCLUDED.last_activity_at
   OR (publication_policy_thread.published_at IS NULL AND EXCLUDED.published_at IS NOT NULL)
   OR (NOT publication_policy_thread.question AND EXCLUDED.question)
RETURNING thread_id;
