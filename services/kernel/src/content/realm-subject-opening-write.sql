-- One Thread snapshot. Null mappings survive the JSON boundary and epochs
-- travel as decimal strings until PostgreSQL reads the bigint column.
INSERT INTO content.realm_subject_candidate AS stored (
  route, realm_id, thread_id, opening_id, revision_id, board_id, kind,
  thread_created_at, thread_published_at, live, source_epoch, source_position,
  original_id, terminal_id, identity_epoch, discussion_type, active
)
SELECT :route::integer, :realm::uuid, :thread::uuid, :opening::uuid, :revision::uuid,
       :board::uuid, :kind::text, :created_at::timestamptz, :published_at::nullable(timestamptz),
       :live::boolean, :epoch::integer, :position::bigint,
       link.original_id, link.terminal_id, link.identity_epoch, link.discussion_type, link.active
FROM jsonb_to_recordset(:links::jsonb) AS link (
  original_id uuid, terminal_id uuid, identity_epoch bigint, discussion_type text, active boolean
)
ORDER BY link.original_id
ON CONFLICT (route, realm_id, original_id, thread_id) DO UPDATE SET
  opening_id = EXCLUDED.opening_id, revision_id = EXCLUDED.revision_id,
  board_id = EXCLUDED.board_id, kind = EXCLUDED.kind,
  thread_published_at = EXCLUDED.thread_published_at,
  live = EXCLUDED.live, source_epoch = EXCLUDED.source_epoch, source_position = EXCLUDED.source_position,
  terminal_id = EXCLUDED.terminal_id, identity_epoch = EXCLUDED.identity_epoch,
  discussion_type = EXCLUDED.discussion_type, active = EXCLUDED.active
WHERE EXCLUDED.live AND stored.thread_created_at = EXCLUDED.thread_created_at
  AND (stored.thread_published_at IS NULL OR stored.thread_published_at = EXCLUDED.thread_published_at)
  AND (NOT stored.live OR (stored.source_epoch, stored.source_position) <= (EXCLUDED.source_epoch, EXCLUDED.source_position));
