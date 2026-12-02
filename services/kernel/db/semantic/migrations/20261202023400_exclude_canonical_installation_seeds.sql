-- migrate:up
-- Match pending_canonical_generation: pristine installation rows never owed
-- a delivery, but a real generation or an older announcement stays due.
ALTER TABLE semantic.partition_subjects
  ALTER COLUMN canonical_delivery_pending SET EXPRESSION AS
    (canonical_delivered_generation < canonical_generation
      AND (NOT canonical_empty_seed OR canonical_generation > 1 OR canonical_announced_generation > 0)),
  ALTER COLUMN canonical_announcement_pending SET EXPRESSION AS
    (canonical_delivered_generation < canonical_generation AND canonical_announced_generation < canonical_generation
      AND (NOT canonical_empty_seed OR canonical_generation > 1 OR canonical_announced_generation > 0));

-- migrate:down
ALTER TABLE semantic.partition_subjects
  ALTER COLUMN canonical_delivery_pending SET EXPRESSION AS
    (canonical_delivered_generation < canonical_generation),
  ALTER COLUMN canonical_announcement_pending SET EXPRESSION AS
    (canonical_delivered_generation < canonical_generation AND canonical_announced_generation < canonical_generation);
