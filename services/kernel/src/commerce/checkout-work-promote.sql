UPDATE commerce.checkout_work SET next_run = statement_timestamp()
WHERE trigger_key = (
  SELECT trigger_key FROM commerce.checkout_work WHERE session_lane = :lane::text AND next_run IS NULL
  ORDER BY ordinal LIMIT 1
);
