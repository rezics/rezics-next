WITH expired AS (
    SELECT quote_id FROM economy.inference
    WHERE book_id = :book AND status = 'quoted' AND expires_at <= statement_timestamp()
    ORDER BY expires_at, quote_id LIMIT 8 FOR UPDATE SKIP LOCKED
), retired AS (
    DELETE FROM economy.inference AS q USING expired
    WHERE q.book_id = :book AND q.quote_id = expired.quote_id
), terms AS (
    SELECT p.book_id, p.price_version, a.scale
    FROM economy.inference_price p
    JOIN economy.asset a USING (book_id, asset_id)
    WHERE p.book_id = :book AND p.price_version = :version AND p.asset_id = :asset
      AND p.recipient_id = :recipient::uuid AND p.model = :model
      AND p.input_per_million = :input::text::bigint AND p.output_per_million = :output::text::bigint
      AND a.transferable
), created AS (
    INSERT INTO economy.inference
        (book_id, quote_id, account_id, purpose, request_hash, price_version, max_input_tokens, max_output_tokens, maximum, expires_at)
    SELECT book_id, :quote::uuid, :account::uuid, :purpose::text, :request_hash::text, price_version,
           :max_input::integer, :max_output::integer, :maximum::text::bigint,
           date_trunc('milliseconds', clock_timestamp()) + make_interval(secs => :ttl::integer)
    FROM terms
    RETURNING expires_at
)
SELECT terms.scale, created.expires_at FROM created CROSS JOIN terms;
