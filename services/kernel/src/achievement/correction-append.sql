-- unbound: one award status and one append-only correction under its account lock.
WITH updated AS (
  UPDATE achievement.award SET revoked = :revoked
  WHERE account_id = :account_id::uuid AND key = :key
  RETURNING account_id, key
)
INSERT INTO achievement.correction (account_id, key, sequence, request_id, operator_id, revoked, reason)
SELECT account_id, key, 1 + COALESCE((
  SELECT sequence FROM achievement.correction c
  WHERE c.account_id = updated.account_id AND c.key = updated.key
  ORDER BY sequence DESC LIMIT 1
), 0), :request_id::uuid, :operator_id::uuid, :revoked, :reason
FROM updated;
