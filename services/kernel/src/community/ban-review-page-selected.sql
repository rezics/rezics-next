-- Read only the selected exact episode containing the authoritative observation time.
SELECT account_id::text AS "accountId", reason, actor::text AS actor,
       lower(valid)::text AS at, upper(valid)::text AS "expiresAt", transaction_id::text AS episode
FROM community.realm_ban
WHERE route = :route::integer AND realm_id = :realm_id::uuid AND account_id = :account_id::uuid
  AND valid @> :at::timestamptz
LIMIT 1;
