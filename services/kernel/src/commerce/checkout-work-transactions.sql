-- A later order update can append movements. A retry after lost command
-- acknowledgement must present the same transaction digest to the creator.
WITH captured AS (
  UPDATE commerce.checkout_work
  SET payload = :transactions::jsonb
  WHERE trigger_key = :key::text AND lease_id = :lease::uuid AND kind = 'royalty' AND payload IS NULL
  RETURNING trigger_key
)
SELECT EXISTS(SELECT FROM captured) AS applied LIMIT 1;
