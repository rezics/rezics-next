-- A single direction seeks limit + 1 raw edges. An unavailable endpoint still consumes its position.
WITH page AS MATERIALIZED (
    (SELECT relation_id, created_at, target_id AS other_id
     FROM content.knowledge_memo_relation
     WHERE NOT :incoming::boolean AND route=:route::integer AND owner_account_id=:owner::uuid AND source_id=:memo::uuid
       AND (created_at,relation_id)<(:before_at::text::timestamptz,:before_id::uuid)
     ORDER BY created_at DESC, relation_id DESC LIMIT :size::integer)
    UNION ALL
    (SELECT relation_id, created_at, source_id AS other_id
     FROM content.knowledge_memo_relation
     WHERE :incoming::boolean AND route=:route::integer AND owner_account_id=:owner::uuid AND target_id=:memo::uuid
       AND (created_at,relation_id)<(:before_at::text::timestamptz,:before_id::uuid)
     ORDER BY created_at DESC, relation_id DESC LIMIT :size::integer)
)
SELECT p.relation_id, to_char(p.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time_key,
       h.memo_id,h.version_id,h.created_at,h.original_captured_at,h.deleted_at,h.pinned,h.tags,h.task_total,h.task_open,
       h.revision_id,h.saved_at,h.excerpt
FROM page p
LEFT JOIN LATERAL (
    SELECT m.memo_id,m.version_id,m.created_at,m.original_captured_at,m.deleted_at,m.pinned,m.tags,m.task_total,m.task_open,
           r.revision_id,r.created_at AS saved_at,r.excerpt
    FROM content.knowledge_memo m
    JOIN content.knowledge_memo_revision r
      ON r.route=m.route AND r.memo_id=m.memo_id AND r.revision_id=m.head_revision_id
    WHERE m.route=:route::integer AND m.owner_account_id=:owner::uuid AND m.memo_id=p.other_id
      AND m.deleted_at IS NULL AND m.purge_started_at IS NULL
    LIMIT 1
) h ON true
ORDER BY p.created_at DESC,p.relation_id DESC;
