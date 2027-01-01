-- Keep the exact PostgreSQL time in the cursor. Milliseconds can skip later rows within the same tick.
SELECT target_id AS "pageId", page_subscribed AS subscribed,
       to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "updatedAt"
FROM library.follow
WHERE route = :route::integer AND account_id = :account::uuid
  AND target_type = 'page' AND state = 'following'
  AND (page_subscribed, updated_at, target_id) < (
    :priority::boolean, COALESCE(:before::nullable(timestamptz), 'infinity'::timestamptz),
    COALESCE(:position::nullable(uuid), 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
ORDER BY page_subscribed DESC, updated_at DESC, target_id DESC
LIMIT :size::integer;
