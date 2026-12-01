SELECT b.option_id, b.revision
FROM content.community_poll_ballot b
WHERE b.route = :route::integer AND b.thread_id = :thread_id::uuid AND b.account_id = :account_id::uuid
LIMIT 1
FOR UPDATE OF b;
