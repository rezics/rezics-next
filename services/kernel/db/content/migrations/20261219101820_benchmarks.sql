-- migrate:up
CREATE TABLE content.benchmark_version (
  route integer NOT NULL,
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  subject_id uuid NOT NULL,
  version text NOT NULL,
  public boolean NOT NULL,
  info jsonb NOT NULL,
  tasks jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (route = get_byte(uuid_send(owner_id),10)*256 + get_byte(uuid_send(owner_id),11)),
  CHECK (jsonb_array_length(tasks) BETWEEN 1 AND 32),
  UNIQUE (owner_id,subject_id,version)
);
CREATE INDEX benchmark_subject ON content.benchmark_version(subject_id,id DESC);
CREATE INDEX benchmark_owner ON content.benchmark_version(owner_id,id DESC);
CREATE INDEX benchmark_public ON content.benchmark_version(id DESC) WHERE public;

CREATE TABLE content.benchmark_entry (
  version_id uuid NOT NULL REFERENCES content.benchmark_version(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  author_id uuid NOT NULL,
  task integer NOT NULL CHECK (task BETWEEN 0 AND 31),
  state text NOT NULL CHECK (state IN ('pending','running','failed','ready')),
  release_id uuid NOT NULL,
  opponent_id uuid,
  payload jsonb NOT NULL,
  summary jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  PRIMARY KEY(version_id,id)
);
CREATE INDEX benchmark_author ON content.benchmark_entry(author_id,version_id,id);
CREATE INDEX benchmark_model ON content.benchmark_entry(release_id,version_id DESC,id DESC)
  WHERE state='ready' AND opponent_id IS NULL;
CREATE INDEX benchmark_waiting ON content.benchmark_entry(created_at,id) WHERE state='pending';
CREATE INDEX benchmark_stalled ON content.benchmark_entry(started_at) WHERE state='running';

-- A rating targets a version + task. A ballot targets a specific pair within the version.
CREATE TABLE content.benchmark_response (
  version_id uuid NOT NULL REFERENCES content.benchmark_version(id) ON DELETE CASCADE,
  target_id uuid NOT NULL,
  task integer NOT NULL CHECK (task BETWEEN 0 AND 31),
  account_id uuid NOT NULL,
  value integer NOT NULL CHECK (value BETWEEN 1 AND 5),
  PRIMARY KEY(version_id,target_id,task,account_id)
);
CREATE INDEX benchmark_respondent ON content.benchmark_response(account_id,version_id,target_id,task);
-- migrate:down
DROP TABLE content.benchmark_response;
DROP TABLE content.benchmark_entry;
DROP TABLE content.benchmark_version;
