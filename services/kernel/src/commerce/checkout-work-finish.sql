WITH finished AS (
  UPDATE commerce.checkout_work
  SET finished_at = statement_timestamp(), failure = :failure::nullable(text),
      intent = NULL, order_id = NULL, payload = NULL, session_lane = NULL,
      next_run = NULL, lease_id = NULL
  WHERE trigger_key = :key::text AND lease_id = :lease::uuid
  RETURNING trigger_key
)
SELECT EXISTS(SELECT FROM finished) AS applied LIMIT 1;
