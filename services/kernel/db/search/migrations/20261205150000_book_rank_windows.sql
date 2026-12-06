-- migrate:up
CREATE TABLE search.book_rank_window (
  partition_no integer NOT NULL CHECK (partition_no = 0),
  observation text COLLATE "C" NOT NULL,
  grant_id uuid NOT NULL REFERENCES search.book_rank_grant(id),
  attempt uuid NOT NULL,
  request_digest text NOT NULL CHECK (request_digest ~ '^[0-9a-f]{64}$'),
  parent_digest text NOT NULL CHECK (parent_digest ~ '^[0-9a-f]{64}$'),
  raw_digest text NOT NULL CHECK (raw_digest ~ '^[0-9a-f]{64}$'),
  raw_count integer NOT NULL CHECK (raw_count BETWEEN 2 AND 32),
  PRIMARY KEY (partition_no, observation),
  UNIQUE (grant_id, attempt),
  FOREIGN KEY (partition_no, observation)
    REFERENCES search.public_filter_observation(partition_no, observation) ON DELETE CASCADE
);

-- migrate:down
DROP TABLE search.book_rank_window;
