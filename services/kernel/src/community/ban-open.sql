-- The temporal primary key admits at most one matching episode at T.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :realm_id::uuid AS realm_id, :account_id::uuid AS account_id,
         :at::timestamptz AS at, :expires_at::nullable(timestamptz) AS expires_at, :reason::text AS reason,
         :actor::uuid AS actor, :transaction_id::uuid AS transaction_id
), existing AS MATERIALIZED (
  SELECT b.* FROM community.realm_ban b, input i
  WHERE b.route = i.route AND b.realm_id = i.realm_id AND b.account_id = i.account_id
    AND b.valid @> i.at
), inserted AS (
  INSERT INTO community.realm_ban (route, realm_id, account_id, valid, reason, actor, transaction_id)
  SELECT route, realm_id, account_id, tstzrange(at, expires_at, '[)'), reason, actor, transaction_id
  FROM input WHERE NOT EXISTS (SELECT 1 FROM existing)
  RETURNING *
), chosen AS (
  SELECT * FROM existing UNION ALL SELECT * FROM inserted
)
SELECT lower(valid)::text AS at, upper(valid)::text AS "expiresAt", reason,
       actor::text AS actor, transaction_id::text AS "transactionId"
FROM chosen;
