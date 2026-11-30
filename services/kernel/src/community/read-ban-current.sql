-- At most two current temporal keys: the actor and an authenticated delegating principal.
SELECT true AS banned
FROM community.realm_ban
WHERE route = :route::integer AND realm_id = :realm_id::uuid
  AND account_id = ANY(:account_ids::uuid[]) AND valid @> :at::timestamptz
LIMIT 1;
