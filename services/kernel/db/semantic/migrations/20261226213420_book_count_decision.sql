-- migrate:up
-- Check the newest decision on one field, including acceptance and abstention.
CREATE INDEX acceptance_current_slot_revision ON semantic.acceptance_current
  (route, subject_id, context_id, slot_id, revision DESC);

-- migrate:down
DROP INDEX semantic.acceptance_current_slot_revision;
