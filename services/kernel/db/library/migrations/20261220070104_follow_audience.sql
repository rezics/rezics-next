-- migrate:up
ALTER TABLE library.follow ADD COLUMN audience text NOT NULL DEFAULT 'private'
  CHECK (audience IN ('public', 'private'));
CREATE INDEX follow_record_page ON library.follow(route, account_id, updated_at, target_id)
  WHERE state = 'following';
CREATE INDEX follow_record_audience_page ON library.follow(route, account_id, audience, updated_at, target_id)
  WHERE state = 'following';

-- A visibility edit is not a count source replacement. Keep every original column under the trigger.
DROP TRIGGER follow_count_source_change ON library.follow;
CREATE TRIGGER follow_count_source_change
  AFTER INSERT OR DELETE OR UPDATE OF route, account_id, target_type, target_id, target_account_kind,
    state, reason, created_at, updated_at, transaction_id ON library.follow
  FOR EACH ROW EXECUTE FUNCTION library.record_follow_count_source();

-- migrate:down
DROP TRIGGER follow_count_source_change ON library.follow;
CREATE TRIGGER follow_count_source_change
  AFTER INSERT OR UPDATE OR DELETE ON library.follow
  FOR EACH ROW EXECUTE FUNCTION library.record_follow_count_source();
DROP INDEX library.follow_record_page;
ALTER TABLE library.follow DROP COLUMN audience;
