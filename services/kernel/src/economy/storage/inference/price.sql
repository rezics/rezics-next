INSERT INTO economy.inference_price
    (book_id, price_version, asset_id, recipient_id, model, input_per_million, output_per_million)
SELECT book_id, :version::text, asset_id, :recipient::uuid, :model::text, :input::text::bigint, :output::text::bigint
FROM economy.asset
WHERE book_id = :book AND asset_id = :asset AND transferable
ON CONFLICT (book_id, price_version) DO NOTHING;
