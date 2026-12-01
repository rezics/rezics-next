-- Bounded keyset seeks. The finite prefix starts after T in the expiry index.
-- Indefinite bans follow it in the original Account ID order.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :realm_id::uuid AS realm_id, :at::timestamptz AS at,
         :after::uuid AS after, :after_expiry::nullable(timestamptz) AS after_expiry,
         :include_finite::boolean AS include_finite, :limit::integer AS page_limit
), finite_keys AS MATERIALIZED (
  SELECT b.route, b.realm_id, b.account_id, b.valid, upper(b.valid) AS expiry
  FROM input i, community.realm_ban b
  WHERE i.include_finite AND b.route = i.route AND b.realm_id = i.realm_id AND NOT upper_inf(b.valid)
    AND upper(b.valid) > i.at AND b.valid @> i.at
    AND (upper(b.valid), b.account_id) > (COALESCE(i.after_expiry, i.at), i.after)
  ORDER BY upper(b.valid), b.account_id
  LIMIT (SELECT page_limit FROM input)
), indefinite_keys AS MATERIALIZED (
  SELECT b.route, b.realm_id, b.account_id, b.valid, NULL::timestamptz AS expiry
  FROM input i, community.realm_ban b
  WHERE b.route = i.route AND b.realm_id = i.realm_id AND upper_inf(b.valid) AND b.valid @> i.at
    AND b.account_id > CASE WHEN i.after_expiry IS NULL THEN i.after ELSE '00000000-0000-0000-0000-000000000000'::uuid END
  ORDER BY b.account_id
  LIMIT (SELECT page_limit FROM input)
), keys AS MATERIALIZED (
  SELECT * FROM (
    SELECT * FROM finite_keys UNION ALL SELECT * FROM indefinite_keys
  ) k
  ORDER BY expiry NULLS LAST, account_id
  LIMIT (SELECT page_limit FROM input)
)
SELECT k.account_id::text AS "accountId", b.reason, b.actor::text AS actor,
       lower(k.valid)::text AS at, k.expiry::text AS "expiresAt", b.transaction_id::text AS episode
FROM keys k
JOIN LATERAL (
  SELECT reason, actor, transaction_id FROM community.realm_ban b
  WHERE b.route = k.route AND b.realm_id = k.realm_id
    AND b.account_id = k.account_id AND b.valid = k.valid
  LIMIT 1
) b ON true
ORDER BY k.expiry NULLS LAST, k.account_id;
