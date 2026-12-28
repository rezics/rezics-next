UPDATE economy.inference
SET status = :status, cost = :cost::text::bigint,
    input_tokens = :input::nullable(integer), output_tokens = :output::nullable(integer),
    operator_id = :operator::nullable(uuid), evidence_id = :evidence::nullable(uuid),
    resolved_at = clock_timestamp()
WHERE book_id = :book AND quote_id = :quote::uuid AND status IN ('reserved', 'uncertain');
