SELECT q.*, p.asset_id, p.recipient_id, p.model, p.input_per_million, p.output_per_million, a.scale,
       q.review_at <= clock_timestamp() AS due
FROM economy.inference q
JOIN economy.inference_price p USING (book_id, price_version)
JOIN economy.asset a USING (book_id, asset_id)
WHERE q.book_id = :book AND q.quote_id = :quote::uuid
  AND (:account::nullable(uuid) IS NULL OR q.account_id = :account::nullable(uuid))
FOR UPDATE OF q;
