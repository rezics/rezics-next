-- migrate:up
ALTER TABLE search.public_filter_observation
  ADD COLUMN stock_rank_execution uuid,
  ADD CONSTRAINT public_filter_observation_stock_rank_owner CHECK (
    stock_rank_execution IS NULL OR (prepared_build IS NULL AND book_rank_copy_cut IS NOT NULL)
  );

-- migrate:down
ALTER TABLE search.public_filter_observation DROP COLUMN stock_rank_execution;
