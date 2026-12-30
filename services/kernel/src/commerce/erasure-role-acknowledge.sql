-- The receiving command calls its verifier even on a repeated Access ACK.
-- An old ACK never authorizes a new participant checkpoint.
WITH written AS (
  UPDATE commerce.erasure_progress p
  SET phase = :outcome::text, blocker = NULL, next_run = NULL, had_data = :applicable::boolean
  WHERE p.route = :route::integer AND p.account_id = :account_id::uuid
    AND p.phase = 'pending' AND p.role_partition = 4096 AND NOT p.restricted_role
    AND NOT EXISTS (
      SELECT FROM access.erasure_acknowledgement a
      WHERE (a.route,a.account_id) = (p.route,p.account_id) AND a.participant = 'commerce'
    )
  RETURNING p.account_id AS id
)
SELECT EXISTS(SELECT FROM written) AS applied LIMIT 1;
