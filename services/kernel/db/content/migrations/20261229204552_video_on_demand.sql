-- migrate:up
-- Storage is charged on first reservation, including unconfirmed slots.
CREATE TABLE content.video_quota (
  owner_id uuid PRIMARY KEY,
  reserved_bytes bigint NOT NULL CHECK (reserved_bytes BETWEEN 0 AND 549755813888)
);

-- A private submission is also the immutable storage namespace for one encode.
-- Rights, catalogue selection and byte identity are frozen when the owner seals it.
CREATE TABLE content.video_submission (
  id uuid PRIMARY KEY,
  route integer NOT NULL CHECK (route = get_byte(uuid_send(id),10)*256 + get_byte(uuid_send(id),11)),
  owner_id uuid,
  subject_id uuid,
  timeline_id uuid NOT NULL,
  draft jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','uploading','verifying','failed','ready','cancelled','erased')),
  review text NOT NULL DEFAULT 'pending' CHECK (review IN ('pending','approved','rejected','appealed')),
  suspended boolean NOT NULL DEFAULT false,
  reviewed_by uuid,
  reviewed_at timestamptz,
  reason text,
  appeal text,
  appealed boolean NOT NULL DEFAULT false,
  failure text,
  plan jsonb,
  counts jsonb,
  digest text,
  reserved_parts integer NOT NULL DEFAULT 0 CHECK (reserved_parts BETWEEN 0 AND 32768),
  confirmed_parts integer NOT NULL DEFAULT 0 CHECK (confirmed_parts BETWEEN 0 AND reserved_parts),
  verified_parts integer NOT NULL DEFAULT 0 CHECK (verified_parts BETWEEN 0 AND confirmed_parts),
  reserved_bytes bigint NOT NULL DEFAULT 0 CHECK (reserved_bytes BETWEEN 0 AND 68719476736),
  confirmed_bytes bigint NOT NULL DEFAULT 0 CHECK (confirmed_bytes BETWEEN 0 AND reserved_bytes),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  expires_at timestamptz,
  CHECK (state = 'erased' OR (owner_id IS NOT NULL AND route = get_byte(uuid_send(owner_id),10)*256 + get_byte(uuid_send(owner_id),11))),
  CHECK (state <> 'ready' OR (subject_id IS NOT NULL AND verified_parts = reserved_parts AND verified_parts > 0 AND digest IS NOT NULL)),
  CHECK (review <> 'approved' OR (state = 'ready' AND reviewed_at IS NOT NULL)),
  CHECK ((state IN ('draft','uploading')) = (expires_at IS NOT NULL))
);
CREATE INDEX video_submission_mine ON content.video_submission (owner_id, id DESC) WHERE state<>'erased';
CREATE INDEX video_submission_mine_work ON content.video_submission (owner_id, subject_id, id DESC) WHERE state<>'erased';
CREATE INDEX video_submission_subject ON content.video_submission (subject_id, id DESC);
CREATE INDEX video_submission_inflight ON content.video_submission (owner_id, id) WHERE state IN ('draft','uploading','verifying');
CREATE INDEX video_submission_review ON content.video_submission (id DESC) WHERE state = 'ready' AND review IN ('pending','appealed');
CREATE INDEX video_submission_review_work ON content.video_submission (subject_id, id DESC) WHERE state = 'ready' AND review IN ('pending','appealed');
CREATE INDEX video_submission_managed ON content.video_submission (id DESC) WHERE state = 'ready';
CREATE INDEX video_submission_managed_work ON content.video_submission (subject_id, id DESC) WHERE state = 'ready';
CREATE INDEX video_submission_account_erasure ON content.video_submission (owner_id,id);
CREATE INDEX video_submission_reviewer ON content.video_submission (reviewed_by, id);

CREATE TABLE content.video_part (
  package_id uuid NOT NULL REFERENCES content.video_submission(id),
  part_index integer NOT NULL CHECK (part_index BETWEEN 0 AND 32768),
  track_id smallint NOT NULL CHECK (track_id BETWEEN 1 AND 64),
  name text NOT NULL,
  byte_count integer NOT NULL CHECK (byte_count BETWEEN 1 AND 16777216),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  etag text,
  duration double precision,
  PRIMARY KEY (package_id, part_index, track_id),
  UNIQUE (package_id, name)
);
CREATE INDEX video_part_sequence ON content.video_part (package_id, track_id, part_index);

-- Only the verifier can create these objects. Client input never supplies a playlist or URL.
CREATE TABLE content.video_playlist (
  package_id uuid NOT NULL REFERENCES content.video_submission(id),
  name text NOT NULL,
  byte_count integer NOT NULL CHECK (byte_count > 0),
  sha256 text NOT NULL,
  etag text NOT NULL,
  PRIMARY KEY (package_id, name)
);

-- An admitted timeline survives the removal of individual encodes of the same cut.
CREATE TABLE content.video_timeline (
  id uuid PRIMARY KEY,
  subject_id uuid NOT NULL,
  duration_ms integer NOT NULL CHECK (duration_ms BETWEEN 1 AND 21600000),
  source_package_id uuid NOT NULL REFERENCES content.video_submission(id)
);

CREATE TABLE content.video_work_policy (
  subject_id uuid PRIMARY KEY,
  suspended boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 0
);

-- Each row is a release of one immutable package into one audience. Releases may
-- overlap. A featured replacement closes the old interval at the new start.
CREATE TABLE content.video_publication (
  id uuid PRIMARY KEY,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  package_id uuid NOT NULL REFERENCES content.video_submission(id),
  subject_id uuid NOT NULL,
  timeline_id uuid NOT NULL,
  context_id uuid NOT NULL,
  realm_id uuid,
  audience text NOT NULL CHECK (audience IN ('public','members')),
  featured boolean NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  withdrawn_at timestamptz,
  CHECK (audience <> 'members' OR realm_id IS NOT NULL),
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX video_publication_package ON content.video_publication (package_id,id DESC);
CREATE INDEX video_publication_work ON content.video_publication (subject_id,context_id,COALESCE(realm_id,'00000000-0000-0000-0000-000000000000'::uuid),featured DESC,id DESC)
  WHERE withdrawn_at IS NULL;
CREATE INDEX video_publication_cut ON content.video_publication (subject_id,context_id,COALESCE(realm_id,'00000000-0000-0000-0000-000000000000'::uuid),timeline_id,featured DESC,id DESC)
  WHERE withdrawn_at IS NULL;
CREATE INDEX video_publication_selection ON content.video_publication (subject_id,context_id,
  COALESCE(realm_id,'00000000-0000-0000-0000-000000000000'::uuid),audience,starts_at DESC)
  WHERE withdrawn_at IS NULL AND featured;

-- Private provenance belongs to the decision, including after a reversal.
CREATE TABLE content.video_decision (
  package_id uuid NOT NULL REFERENCES content.video_submission(id),
  revision integer NOT NULL,
  actor_id uuid,
  principal_id uuid,
  operation text NOT NULL,
  details jsonb NOT NULL,
  decided_at timestamptz NOT NULL,
  PRIMARY KEY (package_id, revision)
);
CREATE INDEX video_decision_review ON content.video_decision (package_id,revision) WHERE operation='review';
CREATE INDEX video_decision_actor ON content.video_decision (actor_id,package_id,revision);
CREATE INDEX video_decision_principal ON content.video_decision (principal_id,package_id,revision);

-- Exactly one checkpoint per package. A new lease fences a late worker. Cleanup
-- replaces verification atomically and gets a second pass after the writer horizon.
CREATE TABLE content.video_job (
  package_id uuid PRIMARY KEY REFERENCES content.video_submission(id),
  route integer NOT NULL,
  phase text NOT NULL CHECK (phase IN ('expire','verify','playlists','purge','sweep','forget')),
  available_at timestamptz NOT NULL,
  lease_id uuid,
  erasure_account_id uuid,
  attempts integer NOT NULL DEFAULT 0,
  progress jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX video_job_erasure ON content.video_job (erasure_account_id) WHERE erasure_account_id IS NOT NULL;
CREATE INDEX video_job_due ON content.video_job (available_at,package_id);

-- migrate:down
DROP TABLE content.video_job, content.video_decision, content.video_publication,
  content.video_work_policy, content.video_timeline, content.video_playlist,
  content.video_part, content.video_submission, content.video_quota;
