-- migrate:up
CREATE TABLE content.conversation_notice_mute (
  route integer NOT NULL,
  account_id uuid NOT NULL,
  thread_id uuid NOT NULL,
  unmuted_at timestamptz,
  CONSTRAINT conversation_notice_mute_account_route_check
    CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11)),
  CONSTRAINT conversation_notice_mute_unmuted_at_check CHECK (isfinite(unmuted_at)),
  PRIMARY KEY (route, account_id, thread_id)
);

CREATE INDEX conversation_notice_mute_expire_idx
  ON content.conversation_notice_mute (route, unmuted_at, account_id, thread_id)
  WHERE unmuted_at IS NOT NULL;
CREATE INDEX conversation_notice_mute_due_idx
  ON content.conversation_notice_mute (unmuted_at, route)
  WHERE unmuted_at IS NOT NULL;

-- migrate:down
DROP TABLE content.conversation_notice_mute;
