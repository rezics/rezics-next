-- migrate:up
ALTER TABLE content.conversation_notice_mute
  ADD COLUMN mute_id uuid DEFAULT gen_random_uuid() NOT NULL;

CREATE UNIQUE INDEX conversation_notice_mute_active_idx
  ON content.conversation_notice_mute (route, account_id, mute_id)
  WHERE unmuted_at IS NULL;

-- migrate:down
DROP INDEX content.conversation_notice_mute_active_idx;
ALTER TABLE content.conversation_notice_mute DROP COLUMN mute_id;
