-- Seek past the last partition even when its oldest account is still busy.
SELECT route FROM library.follow_count_account_work
WHERE (route >> 4) > :after::integer
ORDER BY (route >> 4), oldest_pending_at, route, account_id LIMIT 1;
