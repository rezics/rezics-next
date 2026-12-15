-- migrate:up
-- A bit records only the observed zero journal cut on this exact target.
-- A real receiving row always owns the partition once it exists.
ALTER TABLE search.review_discovery_receiving_scan ADD COLUMN initial_empty bit(4096);

-- migrate:down
-- Unseen homes will need a fresh zero observation. Real progress stays intact.
ALTER TABLE search.review_discovery_receiving_scan DROP COLUMN initial_empty;
