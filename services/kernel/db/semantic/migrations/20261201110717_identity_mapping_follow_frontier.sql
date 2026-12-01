-- migrate:up
ALTER TABLE semantic.identity_epoch_mapping_plan
  ADD COLUMN follow_classified boolean NOT NULL DEFAULT false,
  ADD COLUMN follow_original uuid,
  ADD COLUMN follow_previous_terminal uuid,
  ADD COLUMN follow_terminal uuid,
  ADD CONSTRAINT identity_epoch_mapping_plan_follow_shape CHECK (
    (follow_original IS NULL AND follow_previous_terminal IS NULL AND follow_terminal IS NULL)
    OR (follow_classified AND follow_original IS NOT NULL AND follow_previous_terminal IS NOT NULL
      AND follow_terminal IS NOT NULL
      AND home=(get_byte(uuid_send(follow_original),10)*256+get_byte(uuid_send(follow_original),11))/16)
  );

CREATE INDEX identity_epoch_mapping_plan_follow_originals
  ON semantic.identity_epoch_mapping_plan(partition_no, job_id, unit)
  WHERE follow_original IS NOT NULL;

ALTER TABLE semantic.identity_epoch_mapping_head
  ADD COLUMN follow_enrolled_through integer,
  ADD CONSTRAINT identity_epoch_mapping_head_follow_range
    CHECK (follow_enrolled_through IS NULL OR follow_enrolled_through BETWEEN 0 AND unit);

-- migrate:down
ALTER TABLE semantic.identity_epoch_mapping_head DROP COLUMN follow_enrolled_through;
DROP INDEX semantic.identity_epoch_mapping_plan_follow_originals;
ALTER TABLE semantic.identity_epoch_mapping_plan
  DROP COLUMN follow_classified,
  DROP COLUMN follow_original,
  DROP COLUMN follow_previous_terminal,
  DROP COLUMN follow_terminal;
