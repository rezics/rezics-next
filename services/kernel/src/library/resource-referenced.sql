SELECT target_id FROM library.resource_target
WHERE route = :route::integer AND account_id = :account_id::uuid AND repository_id = :id::uuid
LIMIT 1;
