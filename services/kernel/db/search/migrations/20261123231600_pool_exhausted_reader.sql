-- migrate:up
-- A fenced, inventoried observation can keep one reusable reader alive per physical target.
CREATE TABLE search.public_filter_pit_hold (
  physical_target text COLLATE "C" PRIMARY KEY,
  physical text COLLATE "C" NOT NULL REFERENCES search.public_filter_physical_pit(id) ON DELETE CASCADE
);
CREATE INDEX public_filter_pit_hold_physical ON search.public_filter_pit_hold(physical);

-- migrate:down
DROP TABLE search.public_filter_pit_hold;
