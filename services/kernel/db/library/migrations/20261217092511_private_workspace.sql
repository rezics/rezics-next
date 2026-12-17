-- migrate:up
-- Private, development-only records. A release is immutable. Edits affect organization and access.
CREATE TABLE library.test_workspace_record (
  owner_id uuid NOT NULL,
  entry_id uuid NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision>0),
  item jsonb NOT NULL,
  catalogue jsonb,
  order_id uuid,
  seat_limit integer NOT NULL CHECK (seat_limit BETWEEN 1 AND 10000),
  created_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(owner_id,entry_id),
  UNIQUE(order_id)
);
CREATE INDEX workspace_record_subject ON library.test_workspace_record (owner_id, (item->>'subjectId'));
CREATE INDEX workspace_record_project ON library.test_workspace_record USING gin ((item->'projects'));

CREATE TABLE library.test_workspace_seat (
  owner_id uuid NOT NULL,
  entry_id uuid NOT NULL,
  member_id uuid NOT NULL,
  membership uuid NOT NULL,
  project text NOT NULL,
  expires_at timestamptz,
  PRIMARY KEY(owner_id,entry_id,member_id),
  FOREIGN KEY(owner_id,entry_id) REFERENCES library.test_workspace_record ON DELETE CASCADE
);
CREATE INDEX workspace_member ON library.test_workspace_seat (owner_id,member_id,membership,entry_id);
CREATE TABLE library.test_workspace_curator (
  owner_id uuid NOT NULL,
  member_id uuid NOT NULL,
  membership uuid NOT NULL,
  PRIMARY KEY(owner_id,member_id)
);
CREATE TABLE library.test_workspace_chunk (
  owner_id uuid NOT NULL,
  entry_id uuid NOT NULL,
  sha256 text NOT NULL,
  byte_offset bigint NOT NULL,
  body bytea NOT NULL CHECK (octet_length(body) BETWEEN 1 AND 262144),
  PRIMARY KEY(owner_id,entry_id,sha256,byte_offset),
  FOREIGN KEY(owner_id,entry_id) REFERENCES library.test_workspace_record ON DELETE CASCADE
);
CREATE TABLE library.test_workspace_action (
  owner_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  command_key text NOT NULL,
  intent text NOT NULL,
  receipt jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(owner_id,actor_id,command_key)
);

CREATE INDEX workspace_action_entry ON library.test_workspace_action (owner_id,(receipt->>'entryId'));

-- migrate:down
DROP TABLE library.test_workspace_action;
DROP TABLE library.test_workspace_chunk;
DROP TABLE library.test_workspace_curator;
DROP TABLE library.test_workspace_seat;
DROP TABLE library.test_workspace_record;
