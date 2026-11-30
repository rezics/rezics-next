-- migrate:up
-- The native wake and the conditional announcement must agree on untouched installation seeds.
ALTER TABLE semantic.partition_subjects
  ALTER COLUMN canonical_delivery_pending SET EXPRESSION AS (
    canonical_delivered_generation < canonical_generation
    AND (NOT canonical_empty_seed OR canonical_generation > 1 OR canonical_announced_generation > 0)
  ),
  ALTER COLUMN canonical_announcement_pending SET EXPRESSION AS (
    canonical_delivered_generation < canonical_generation AND canonical_announced_generation < canonical_generation
    AND (NOT canonical_empty_seed OR canonical_generation > 1 OR canonical_announced_generation > 0)
  );

CREATE OR REPLACE VIEW semantic.pending_canonical_generation AS
SELECT partition_no, canonical_generation, canonical_announced_generation FROM semantic.partition_subjects
WHERE canonical_delivery_pending;

-- migrate:down
CREATE OR REPLACE VIEW semantic.pending_canonical_generation AS
SELECT partition_no, canonical_generation, canonical_announced_generation FROM semantic.partition_subjects
WHERE canonical_delivered_generation < canonical_generation
  AND (NOT canonical_empty_seed OR canonical_generation > 1 OR canonical_announced_generation > 0);

ALTER TABLE semantic.partition_subjects
  ALTER COLUMN canonical_delivery_pending SET EXPRESSION AS (canonical_delivered_generation < canonical_generation),
  ALTER COLUMN canonical_announcement_pending SET EXPRESSION AS (
    canonical_delivered_generation < canonical_generation AND canonical_announced_generation < canonical_generation
  );
