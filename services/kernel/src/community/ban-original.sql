SELECT actor::text AS actor, reason <> '' AS has_reason,
  lower(valid) < :at::timestamptz AND (:episode::nullable(uuid) IS NULL OR transaction_id = :episode::nullable(uuid)) AS closable
FROM community.realm_ban
WHERE route = :route::integer AND realm_id = :realm_id::uuid AND account_id = :account_id::uuid
  AND valid @> :at::timestamptz
LIMIT 1 FOR UPDATE;
