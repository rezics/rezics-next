-- migrate:up
CREATE TABLE messaging.delivery_head (
  account_id uuid PRIMARY KEY,
  position bigint NOT NULL DEFAULT 0 CHECK (position >= 0),
  notify boolean NOT NULL DEFAULT false
);

CREATE TABLE messaging.delivery_change (
  account_id uuid NOT NULL REFERENCES messaging.delivery_head (account_id) ON DELETE CASCADE,
  position bigint NOT NULL CHECK (position > 0),
  kind text NOT NULL,
  conversation_id uuid,
  membership_id uuid,
  message_id uuid,
  PRIMARY KEY (account_id, position),
  CHECK (
    (kind = 'conversations' AND conversation_id IS NULL AND membership_id IS NULL AND message_id IS NULL)
    OR (kind = 'read' AND conversation_id IS NOT NULL AND membership_id IS NOT NULL AND message_id IS NULL)
    OR (kind = 'message' AND conversation_id IS NOT NULL AND membership_id IS NOT NULL AND message_id IS NOT NULL)
  )
);

-- migrate:down
DROP TABLE messaging.delivery_change;
DROP TABLE messaging.delivery_head;
