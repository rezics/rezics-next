UPDATE library.resource_target SET repository_id = NULL
WHERE route = :route::integer AND account_id = :account_id::uuid AND resource_id = :id::uuid
  AND target_id = ANY(:targets::uuid[]) AND repository_id IS NOT NULL;
