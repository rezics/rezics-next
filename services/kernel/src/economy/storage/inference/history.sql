SELECT q.quote_id, q.purpose, q.price_version, q.max_input_tokens, q.max_output_tokens, q.maximum, q.expires_at,
       q.reserved_at, q.status, q.input_tokens, q.output_tokens, q.cost, q.review_at <= statement_timestamp() AS due,
       p.asset_id, p.model, p.input_per_million, p.output_per_million, a.scale
FROM economy.inference q
JOIN economy.inference_price p USING (book_id, price_version)
JOIN economy.asset a USING (book_id, asset_id)
WHERE q.book_id = :book AND q.account_id = :account::uuid AND q.reserved_at IS NOT NULL
  AND (q.reserved_at, q.quote_id) < (:at::text::timestamptz, :quote::uuid)
ORDER BY q.reserved_at DESC, q.quote_id DESC
LIMIT :take::integer;
