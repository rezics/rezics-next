-- migrate:up
ALTER TABLE content.feed_activity
  DROP CONSTRAINT feed_activity_target_type_check,
  ADD CONSTRAINT feed_activity_target_type_check CHECK (target_type IN ('subject','collection','space','realm_category'));

-- migrate:down
DELETE FROM content.feed_inbox WHERE activity->'target'->>'type' = 'realm_category';
DELETE FROM content.feed_activity WHERE target_type = 'realm_category';
ALTER TABLE content.feed_activity
  DROP CONSTRAINT feed_activity_target_type_check,
  ADD CONSTRAINT feed_activity_target_type_check CHECK (target_type IN ('subject','collection','space'));
