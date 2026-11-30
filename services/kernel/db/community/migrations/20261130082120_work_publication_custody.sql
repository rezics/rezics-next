-- migrate:up

CREATE TABLE community.publication_subject_candidate (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  subject_id uuid NOT NULL,
  realm_id uuid NOT NULL,
  seek_key uuid NOT NULL DEFAULT gen_random_uuid(),
  PRIMARY KEY (route, subject_id, realm_id),
  UNIQUE (route, subject_id, seek_key),
  CHECK (route = get_byte(uuid_send(subject_id), 10) * 256 + get_byte(uuid_send(subject_id), 11))
);

CREATE TABLE community.publication_subject_reservation (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  subject_id uuid NOT NULL,
  intent_id uuid NOT NULL,
  realm_id uuid NOT NULL,
  realm_revision_id uuid NOT NULL,
  expected_head uuid,
  source_partition integer NOT NULL CHECK (source_partition BETWEEN 0 AND 4095),
  source_epoch integer NOT NULL CHECK (source_epoch > 0),
  source_node text NOT NULL,
  source_generation uuid NOT NULL,
  source_position bigint NOT NULL CHECK (source_position > 0),
  source_transaction_id uuid NOT NULL,
  owner_epoch integer NOT NULL CHECK (owner_epoch > 0),
  owner_node text NOT NULL,
  owner_generation uuid NOT NULL,
  recorded_transaction_id uuid NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  dispatched_transaction_id uuid,
  dispatched_at timestamptz,
  PRIMARY KEY (route, subject_id, intent_id),
  CHECK (route = get_byte(uuid_send(subject_id), 10) * 256 + get_byte(uuid_send(subject_id), 11)),
  CHECK (source_partition = (get_byte(uuid_send(intent_id), 10) * 256 + get_byte(uuid_send(intent_id), 11)) / 16),
  CHECK ((route >> 4) <> source_partition),
  CHECK (substring(uuid_send(intent_id), 11, 2) = substring(uuid_send(realm_id), 11, 2)),
  CHECK (substring(uuid_send(realm_revision_id), 11, 2) = substring(uuid_send(realm_id), 11, 2)),
  CHECK (substring(uuid_send(expected_head), 11, 2) = substring(uuid_send(realm_id), 11, 2)),
  CHECK (created_at < expires_at),
  CHECK ((dispatched_transaction_id IS NULL) = (dispatched_at IS NULL)
    AND (dispatched_at IS NULL OR (created_at <= dispatched_at AND dispatched_at < expires_at)))
);

-- migrate:down
-- Forward only. A pending dispatch retains its receipt and candidate across deployments.
