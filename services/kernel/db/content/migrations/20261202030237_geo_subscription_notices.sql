-- migrate:up
ALTER TABLE content.notice ADD COLUMN geo_context jsonb;
ALTER TABLE content.notice ADD CONSTRAINT notice_geo_context_check CHECK (
  (kind = 'geo_subscription' AND geo_context IS NOT NULL AND jsonb_typeof(geo_context) = 'object') OR
  (kind <> 'geo_subscription' AND geo_context IS NULL)
);
ALTER TABLE content.notice DROP CONSTRAINT notice_kind_check;
ALTER TABLE content.notice ADD CONSTRAINT notice_kind_check
  CHECK (kind IN ('reply', 'mention', 'thread_watch', 'board_activity', 'geo_subscription', 'moderation_decision'));
ALTER TABLE content.notice_finalization DROP CONSTRAINT notice_finalization_kind_check;
ALTER TABLE content.notice_finalization ADD CONSTRAINT notice_finalization_kind_check
  CHECK (kind IN ('reply', 'mention', 'thread_watch', 'board_activity', 'geo_subscription'));

-- migrate:down
DELETE FROM content.notice WHERE kind = 'geo_subscription';
DELETE FROM content.notice_finalization WHERE kind = 'geo_subscription';
ALTER TABLE content.notice DROP COLUMN geo_context;
ALTER TABLE content.notice DROP CONSTRAINT notice_kind_check;
ALTER TABLE content.notice ADD CONSTRAINT notice_kind_check
  CHECK (kind IN ('reply', 'mention', 'thread_watch', 'board_activity', 'moderation_decision'));
ALTER TABLE content.notice_finalization DROP CONSTRAINT notice_finalization_kind_check;
ALTER TABLE content.notice_finalization ADD CONSTRAINT notice_finalization_kind_check
  CHECK (kind IN ('reply', 'mention', 'thread_watch', 'board_activity'));
