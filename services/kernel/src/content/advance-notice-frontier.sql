INSERT INTO content.notice_seen AS frontier
  (route, account_id, seen_notice_id, seen_created_at, seen_at)
VALUES (:route::integer, :account_id::uuid, :notice_id::uuid, :created_at::timestamptz, :seen_at::timestamptz)
ON CONFLICT (route, account_id) DO UPDATE
SET seen_notice_id = EXCLUDED.seen_notice_id,
    seen_created_at = EXCLUDED.seen_created_at,
    seen_at = EXCLUDED.seen_at
WHERE (frontier.seen_created_at, frontier.seen_notice_id)
    < (EXCLUDED.seen_created_at, EXCLUDED.seen_notice_id);
