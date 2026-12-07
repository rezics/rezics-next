-- migrate:up
ALTER TABLE core.history_event_consumer
  ADD COLUMN coordinate_only boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT history_event_consumer_coordinate_only_check
    CHECK (NOT coordinate_only OR state = 'completed');

-- migrate:down
ALTER TABLE core.history_event_consumer
  DROP CONSTRAINT history_event_consumer_coordinate_only_check,
  DROP COLUMN coordinate_only;
