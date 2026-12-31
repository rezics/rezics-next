SELECT completion_seq::text AS head
FROM library.owner_write_counter
WHERE route = :route::integer AND account_id = :account_id::uuid
LIMIT 1;
