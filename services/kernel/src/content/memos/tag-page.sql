-- The limit inside each probe precedes the prefix check. One nonmatching successor ends the walk.
WITH RECURSIVE picks AS (
    (SELECT tag_key, memo_id, slot, 1 AS ordinal
     FROM content.knowledge_memo_tag
     WHERE route=:route::integer AND owner_account_id=:owner::uuid AND tag_key>=:start_key::text
     ORDER BY tag_key, captured_at DESC, memo_id DESC LIMIT 1)
    UNION ALL
    SELECT t.tag_key, t.memo_id, t.slot, p.ordinal + 1
    FROM picks p
    CROSS JOIN LATERAL (
        SELECT tag_key, memo_id, slot
        FROM content.knowledge_memo_tag
        WHERE route=:route::integer AND owner_account_id=:owner::uuid AND tag_key>p.tag_key
        ORDER BY tag_key, captured_at DESC, memo_id DESC LIMIT 1
    ) t
    WHERE p.ordinal<:size::integer AND starts_with(p.tag_key,:prefix::text)
)
SELECT h.label
FROM picks p
CROSS JOIN LATERAL (
    SELECT tags[p.slot] AS label FROM content.knowledge_memo
    WHERE route=:route::integer AND owner_account_id=:owner::uuid AND memo_id=p.memo_id
      AND deleted_at IS NULL AND purge_started_at IS NULL
    LIMIT 1
) h
WHERE starts_with(p.tag_key,:prefix::text)
ORDER BY p.ordinal;
