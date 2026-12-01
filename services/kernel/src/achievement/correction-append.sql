-- unbound: one award status and one append-only correction under its account lock.
WITH updated AS (
  UPDATE achievement.award AS a SET revoked = input.revoked,
    show_profile = a.show_profile AND NOT input.revoked,
    show_inbox = a.show_inbox AND NOT input.revoked
  FROM (SELECT :revoked::boolean AS revoked) input
  WHERE a.account_id = :account_id::uuid AND a.key = :key
  RETURNING a.account_id, a.key, a.revoked
)
INSERT INTO achievement.correction (account_id, key, sequence, request_id, operator_id, revoked, reason)
SELECT account_id, key, 1 + COALESCE((
  SELECT sequence FROM achievement.correction c
  WHERE c.account_id = updated.account_id AND c.key = updated.key
  ORDER BY sequence DESC LIMIT 1
), 0), :request_id::uuid, :operator_id::uuid, updated.revoked, :reason
FROM updated;
