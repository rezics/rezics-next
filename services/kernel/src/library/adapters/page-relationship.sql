SELECT page_subscribed AS subscribed
FROM library.follow
WHERE route = :route::integer AND account_id = :account::uuid
  AND target_type = 'page' AND target_id = :page::uuid AND state = 'following';
