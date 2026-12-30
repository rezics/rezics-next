SELECT 1 AS recorded
FROM access.erasure_acknowledgement
WHERE route = :route::integer AND account_id = :account_id::uuid
  AND participant = 'commerce' AND outcome = :outcome::text AND retained = '[]'::jsonb
LIMIT 1 FOR SHARE;
