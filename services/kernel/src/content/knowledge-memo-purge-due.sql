-- One raw key, including a row awaiting its terminal owner or a temporarily unwritable home.
SELECT route, owner_account_id, memo_id, version_id, deleted_at::text AS through, purge_order
FROM content.knowledge_memo
WHERE deleted_at IS NOT NULL AND NOT legal_hold AND deleted_at <= :cutoff::text::timestamptz
  AND (deleted_at, route, purge_order) > (:through::text::timestamptz, :after_route::integer, :after_order::uuid)
ORDER BY deleted_at, route, purge_order LIMIT 1;
