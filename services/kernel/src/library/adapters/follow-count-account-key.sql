-- A terminal owner can remain indexed until its own erasure phase. Seek past it
-- without changing the oldest pending time used by the health gate.
SELECT account_id, route, oldest_pending_at::text AS "pendingAt"
FROM library.follow_count_account_work
WHERE (route >> 4) = :partition::integer
  AND (oldest_pending_at,route,account_id) > (:after_at::text::timestamptz,:after_route::integer,:after_id::uuid)
ORDER BY oldest_pending_at,route,account_id LIMIT 1;
