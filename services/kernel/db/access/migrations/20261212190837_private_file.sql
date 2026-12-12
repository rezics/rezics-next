-- migrate:up
-- Deletion leaves the identity spent, so a delayed start cannot resurrect a removed archive.
CREATE TABLE access.private_file_identity (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  account_id uuid NOT NULL,
  snapshot_id uuid NOT NULL,
  generation integer NOT NULL CHECK (generation > 0),
  PRIMARY KEY (route, account_id, snapshot_id),
  UNIQUE (route, account_id, generation),
  CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11))
);

CREATE TABLE access.private_file (
  route integer NOT NULL,
  account_id uuid NOT NULL,
  snapshot_id uuid NOT NULL,
  profile_id text NOT NULL CHECK (profile_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  kind text NOT NULL CHECK (kind IN ('vn-save','minecraft-world','local-save')),
  world_id text CHECK (world_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  parent_id uuid,
  size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 1 AND 2147483648),
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL,
  state text NOT NULL CHECK (state IN ('uploading','complete','deleting')),
  next_chunk integer NOT NULL DEFAULT 0 CHECK (next_chunk BETWEEN 0 AND (size_bytes+524287)/524288),
  hash_state bytea CHECK (octet_length(hash_state) = 32),
  PRIMARY KEY (route, account_id, snapshot_id),
  FOREIGN KEY (route, account_id, snapshot_id) REFERENCES access.private_file_identity,
  CHECK ((world_id IS NOT NULL) = (kind = 'minecraft-world')),
  CHECK (parent_id IS DISTINCT FROM snapshot_id),
  CHECK (state <> 'complete' OR next_chunk = (size_bytes+524287)/524288)
);

CREATE TABLE access.private_file_chunk (
  route integer NOT NULL,
  account_id uuid NOT NULL,
  snapshot_id uuid NOT NULL,
  chunk_index integer NOT NULL CHECK (chunk_index BETWEEN 0 AND 4095),
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  payload bytea NOT NULL CHECK (octet_length(payload) BETWEEN 1 AND 524288),
  PRIMARY KEY (route, account_id, snapshot_id, chunk_index),
  FOREIGN KEY (route, account_id, snapshot_id) REFERENCES access.private_file
);
ALTER TABLE access.private_file_chunk ALTER COLUMN payload SET STORAGE EXTERNAL;

-- migrate:down
DROP TABLE access.private_file_chunk;
DROP TABLE access.private_file;
DROP TABLE access.private_file_identity;
