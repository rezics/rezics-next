-- migrate:up
ALTER TABLE search.discovery_book_view
  ADD COLUMN withdrawal_generation bigint,
  ADD COLUMN settled_withdrawal jsonb,
  ADD CONSTRAINT discovery_book_view_settled_withdrawal_check CHECK (
    (withdrawal_generation IS NULL AND settled_withdrawal IS NULL)
    OR (withdrawal_generation IS NOT NULL AND withdrawal_generation > 0 AND jsonb_typeof(settled_withdrawal) = 'object'
        AND settled_withdrawal IS NOT NULL)
  );

-- migrate:down
ALTER TABLE search.discovery_book_view
  DROP CONSTRAINT discovery_book_view_settled_withdrawal_check,
  DROP COLUMN settled_withdrawal,
  DROP COLUMN withdrawal_generation;
