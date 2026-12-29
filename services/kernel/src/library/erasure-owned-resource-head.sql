DELETE FROM library.resource_head
WHERE route = :route::integer AND account_id = :account_id::uuid
RETURNING true AS removed;
