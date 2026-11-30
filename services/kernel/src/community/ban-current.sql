-- One exact temporal key seek; earlier episodes cannot match at T.
SELECT true AS banned
FROM community.realm_ban
WHERE route = :route::integer AND realm_id = :realm_id::uuid
  AND account_id = :account_id::uuid AND valid @> :at::timestamptz;
