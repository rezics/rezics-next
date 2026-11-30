-- Close only the interval containing T, including a scheduled finite interval.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :realm_id::uuid AS realm_id, :account_id::uuid AS account_id,
         :at::timestamptz AS at, :expected_episode::nullable(uuid) AS expected_episode
)
UPDATE community.realm_ban b
SET valid = tstzrange(lower(b.valid), i.at, '[)')
FROM input i
WHERE b.route = i.route AND b.realm_id = i.realm_id AND b.account_id = i.account_id
  AND b.valid @> i.at AND lower(b.valid) < i.at
  AND (i.expected_episode IS NULL OR i.expected_episode = b.transaction_id)
RETURNING b.account_id::text AS "accountId";
