INSERT INTO economy.inference_daily AS d (book_id, account_id, asset_id, reserved_day, committed)
VALUES (:book, :account::uuid, :asset, :day::text::date, :maximum::text::bigint)
ON CONFLICT (book_id, account_id, asset_id, reserved_day)
DO UPDATE SET committed = d.committed + EXCLUDED.committed
WHERE d.committed <= :cap::text::bigint - EXCLUDED.committed;
