UPDATE commerce.checkout_work
SET lease_id = NULL, attempt = attempt + 1, next_run = statement_timestamp() + interval '1 second' * :delay::integer
WHERE trigger_key = :key::text AND lease_id = :lease::uuid;
