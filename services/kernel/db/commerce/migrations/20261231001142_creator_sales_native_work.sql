-- migrate:up
-- A lease controls only when to inspect one home. The epoch frontier and
-- generation-checked native work remain the only evidence of progress.
CREATE TABLE commerce.creator_sales_sweep (
  partition_no integer PRIMARY KEY CHECK (partition_no BETWEEN 0 AND 4095),
  next_run timestamptz NOT NULL,
  lease_id uuid,
  attempt integer NOT NULL DEFAULT 0 CHECK (attempt >= 0)
);

INSERT INTO commerce.creator_sales_sweep (partition_no, next_run)
SELECT home, date_bin(interval '10 minutes', statement_timestamp(), timestamptz 'epoch') + interval '10 minutes'
FROM generate_series(0, 4095) AS homes(home);

CREATE INDEX creator_sales_sweep_due ON commerce.creator_sales_sweep (next_run, partition_no);

-- migrate:down
DROP TABLE commerce.creator_sales_sweep;
