-- migrate:up
-- Owner routing stays private. Opaque public locators contain no account route or source ID.
CREATE TABLE content.conversation (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  conversation_id uuid NOT NULL,
  owner_account_id uuid NOT NULL,
  revision_id uuid NOT NULL,
  title text NOT NULL,
  message_count integer NOT NULL CHECK (message_count BETWEEN 1 AND 2000),
  draft jsonb NOT NULL,
  public_id uuid UNIQUE,
  publication_id uuid,
  publication jsonb,
  disclosed_title text,
  disclosed_count integer,
  disclosed_subjects uuid[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (route, conversation_id),
  CHECK (route = get_byte(uuid_send(conversation_id),10)*256 + get_byte(uuid_send(conversation_id),11)),
  CHECK (route = get_byte(uuid_send(owner_account_id),10)*256 + get_byte(uuid_send(owner_account_id),11)),
  CHECK (route = get_byte(uuid_send(revision_id),10)*256 + get_byte(uuid_send(revision_id),11)),
  CHECK (num_nonnulls(public_id,publication_id,publication,disclosed_title,disclosed_count) IN (0,5)),
  CHECK (cardinality(disclosed_subjects) <= 64)
);
CREATE INDEX conversation_owned ON content.conversation(route,owner_account_id,conversation_id);
CREATE TABLE content.conversation_subject (
  subject_id uuid NOT NULL,
  public_id uuid NOT NULL REFERENCES content.conversation(public_id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('about','generatedBy','participant','application','any')),
  PRIMARY KEY(subject_id,role,public_id)
);
CREATE INDEX conversation_subject_public ON content.conversation_subject(public_id);
-- migrate:down
DROP TABLE content.conversation_subject;
DROP TABLE content.conversation;
