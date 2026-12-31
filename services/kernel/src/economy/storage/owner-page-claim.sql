WITH claimed AS (
  INSERT INTO economy.owner_page AS p (book_id, lane, scope, lease_id, next_run)
  VALUES (:book, :lane, :scope, gen_random_uuid(), statement_timestamp() + interval '2 minutes')
  ON CONFLICT (book_id, lane, scope) DO UPDATE
  SET lease_id = EXCLUDED.lease_id, next_run = EXCLUDED.next_run
  WHERE p.next_run <= statement_timestamp()
  RETURNING lease_id, after_instrument, credit_asset, credit_expires_at
)
SELECT lease_id AS token, after_instrument AS "afterInstrument", credit_asset AS "assetId",
       credit_expires_at::text AS "expiresAt"
FROM claimed LIMIT 1;
