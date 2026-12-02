-- migrate:up
CREATE SCHEMA messaging;

CREATE TABLE messaging.conversation (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('direct', 'group')),
  title text,
  title_author_id uuid,
  group_create_key text CHECK (octet_length(group_create_key) BETWEEN 1 AND 1020),
  owner_account_id uuid,
  direct_first uuid,
  direct_second uuid,
  direct_state text CHECK (direct_state IN ('pending', 'open', 'closed')),
  accepted boolean NOT NULL DEFAULT false,
  position bigint NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 9007199254740991),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  retired_at timestamptz,
  UNIQUE (direct_first, direct_second),
  UNIQUE (title_author_id, group_create_key),
  CHECK ((group_create_key IS NULL) = (title_author_id IS NULL)),
  CHECK (
    (kind = 'group' AND title IS NOT NULL AND char_length(title) BETWEEN 1 AND 120 AND (title_author_id IS NOT NULL OR title = 'Group conversation')
     AND direct_first IS NULL AND direct_second IS NULL AND direct_state IS NULL AND NOT accepted)
    OR
    (kind = 'direct' AND title IS NULL AND title_author_id IS NULL AND owner_account_id IS NULL AND direct_state IS NOT NULL
     AND ((direct_first < direct_second AND direct_first IS NOT NULL AND direct_second IS NOT NULL)
       OR (direct_state = 'closed' AND direct_first IS NULL AND direct_second IS NULL))
     AND (direct_state <> 'open' OR accepted))
  )
);

CREATE INDEX messaging_conversation_first ON messaging.conversation (direct_first, id) WHERE direct_first IS NOT NULL;
CREATE INDEX messaging_conversation_second ON messaging.conversation (direct_second, id) WHERE direct_second IS NOT NULL;
CREATE INDEX messaging_conversation_title_author ON messaging.conversation (title_author_id, id) WHERE title_author_id IS NOT NULL;
CREATE INDEX messaging_conversation_retired ON messaging.conversation (retired_at, id) WHERE retired_at IS NOT NULL;
CREATE INDEX messaging_conversation_owner ON messaging.conversation (owner_account_id, id) WHERE owner_account_id IS NOT NULL;

CREATE TABLE messaging.member (
  conversation_id uuid NOT NULL REFERENCES messaging.conversation (id),
  account_id uuid NOT NULL,
  membership_id uuid NOT NULL DEFAULT gen_random_uuid(),
  state text NOT NULL CHECK (state IN ('invited', 'active')),
  activity_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds', clock_timestamp()),
  member_since timestamptz NOT NULL DEFAULT clock_timestamp(),
  first_position bigint NOT NULL DEFAULT 1 CHECK (first_position > 0),
  read_position bigint NOT NULL DEFAULT 0,
  read_message_id uuid,
  own_total bigint NOT NULL DEFAULT 0 CHECK (own_total >= 0),
  own_total_at_read bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, account_id),
  CHECK (read_position >= first_position - 1),
  CHECK (own_total_at_read BETWEEN 0 AND own_total),
  CHECK ((read_message_id IS NULL) = (read_position = first_position - 1))
);

CREATE INDEX messaging_member_inbox ON messaging.member (account_id, activity_at DESC, conversation_id DESC);
CREATE INDEX messaging_member_erasure ON messaging.member (account_id, conversation_id);

CREATE TABLE messaging.message (
  conversation_id uuid NOT NULL REFERENCES messaging.conversation (id),
  position bigint NOT NULL CHECK (position BETWEEN 1 AND 9007199254740991),
  id uuid NOT NULL,
  sender_account_id uuid,
  sender_index bigint,
  client_message_id uuid,
  body text,
  created_at timestamptz,
  PRIMARY KEY (conversation_id, position),
  UNIQUE (conversation_id, id),
  CHECK (
    (sender_account_id IS NULL AND sender_index IS NULL AND client_message_id IS NULL AND body IS NULL
     AND created_at IS NULL)
    OR
    (sender_account_id IS NOT NULL AND sender_index IS NOT NULL AND sender_index > 0
     AND client_message_id IS NOT NULL AND body IS NOT NULL AND octet_length(body) BETWEEN 1 AND 16000
     AND created_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX messaging_message_replay
  ON messaging.message (conversation_id, sender_account_id, client_message_id) WHERE sender_account_id IS NOT NULL;
CREATE INDEX messaging_message_sender_position
  ON messaging.message (sender_account_id, conversation_id, position) WHERE sender_account_id IS NOT NULL;

-- migrate:down
DROP SCHEMA messaging CASCADE;
