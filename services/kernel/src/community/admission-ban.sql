-- A command may have minted T before a newer ban committed under the same Realm
-- lock. Refuse that stale command even if the newer ban has already ended.
SELECT true AS blocked
FROM community.realm_ban
WHERE route = :route::integer AND realm_id = :realm_id::uuid AND account_id = :account_id::uuid
  AND valid && tstzrange(:at::timestamptz, NULL, '[)')
LIMIT 1;
