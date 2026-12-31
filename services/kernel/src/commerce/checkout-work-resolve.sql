-- The recorded order owns the immutable Session. A retry must resolve it again.
UPDATE commerce.checkout_work SET
  session_lane = :lane::text, order_id = :order_id::uuid, intent = :intent::text,
  lease_id = NULL, payload = NULL, attempt = 0,
  next_run = CASE WHEN NOT EXISTS (
    SELECT FROM commerce.checkout_work WHERE session_lane = :lane AND next_run IS NOT NULL
  ) THEN statement_timestamp() END
WHERE trigger_key = :key::text AND lease_id = :lease::uuid AND session_lane IS NULL;
