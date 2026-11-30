-- migrate:up

CREATE TABLE community.publication_intent (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  intent_id uuid NOT NULL,
  realm_id uuid NOT NULL,
  realm_revision_id uuid NOT NULL,
  subject_id uuid NOT NULL,
  expected_head uuid,
  accepted_transaction_id uuid NOT NULL,
  source_node text NOT NULL,
  source_epoch integer NOT NULL CHECK (source_epoch >= 0),
  source_generation uuid NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
  aborted_transaction_id uuid,
  aborted_at timestamptz,
  PRIMARY KEY (route, intent_id),
  CHECK (route = get_byte(uuid_send(intent_id), 10) * 256 + get_byte(uuid_send(intent_id), 11)),
  CHECK (route = get_byte(uuid_send(realm_id), 10) * 256 + get_byte(uuid_send(realm_id), 11)),
  CHECK (route = get_byte(uuid_send(realm_revision_id), 10) * 256 + get_byte(uuid_send(realm_revision_id), 11)),
  CHECK (route = get_byte(uuid_send(expected_head), 10) * 256 + get_byte(uuid_send(expected_head), 11)),
  CHECK ((route >> 4) <> ((get_byte(uuid_send(subject_id), 10) * 256 + get_byte(uuid_send(subject_id), 11)) >> 4)),
  CHECK ((aborted_transaction_id IS NULL) = (aborted_at IS NULL) AND (aborted_at IS NULL OR aborted_at >= created_at))
);

-- migrate:down
-- Forward only. The Realm terminal decision remains durable across deployment.
