-- migrate:up
-- Storage is charged on first reservation, including unconfirmed slots.
CREATE TABLE content.video_quota (
  owner_id uuid PRIMARY KEY,
  reserved_bytes bigint NOT NULL CHECK (reserved_bytes BETWEEN 0 AND 549755813888)
);

-- A private submission is also the immutable storage namespace for one encode.
-- Rights, catalogue selection and byte identity are frozen when the owner seals it.
CREATE TABLE content.video_submission (
    deleted_at timestamptz,
  id uuid PRIMARY KEY,
  route integer NOT NULL CHECK (route = get_byte(uuid_send(id),10)*256 + get_byte(uuid_send(id),11)),
  owner_id uuid,
  subject_id uuid,
  timeline_id uuid NOT NULL,
  draft jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','uploading','verifying','failed','ready','erased')),
  review text NOT NULL DEFAULT 'pending' CHECK (review IN ('pending','approved','rejected','appealed')),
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
CREATE INDEX video_submission_mine ON content.video_submission (owner_id, id DESC) WHERE deleted_at IS NULL AND state<>'erased';
CREATE INDEX video_submission_mine_work ON content.video_submission (owner_id, subject_id, id DESC) WHERE deleted_at IS NULL AND state<>'erased';
CREATE INDEX video_submission_subject ON content.video_submission (subject_id, id DESC);
CREATE INDEX video_submission_inflight ON content.video_submission (owner_id, id) WHERE deleted_at IS NULL AND state IN ('draft','uploading','verifying');
CREATE INDEX video_submission_review ON content.video_submission (id DESC) WHERE deleted_at IS NULL AND state = 'ready' AND review IN ('pending','appealed');
CREATE INDEX video_submission_review_work ON content.video_submission (subject_id, id DESC) WHERE deleted_at IS NULL AND state = 'ready' AND review IN ('pending','appealed');
CREATE INDEX video_submission_managed ON content.video_submission (id DESC) WHERE deleted_at IS NULL AND state = 'ready';
CREATE INDEX video_submission_managed_work ON content.video_submission (subject_id, id DESC) WHERE deleted_at IS NULL AND state = 'ready';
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

-- Work owns the cut even when a cited external edition predates every hosted
-- copy. Its opaque ID does not route storage or imply the creator's identity.
CREATE TABLE content.video_timeline (
  subject_id uuid NOT NULL,
  id uuid NOT NULL,
  duration_ms integer NOT NULL CHECK (duration_ms BETWEEN 1 AND 21600000),
  source_package_id uuid NOT NULL,
  PRIMARY KEY (subject_id,id)
);

CREATE TABLE content.video_work_policy (
  subject_id uuid PRIMARY KEY,
  suspended boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 0
);

-- Publication commands write only on the work home. The uploader retains
-- custody on their own home, including the ability to erase private data.
CREATE TABLE content.video_directory (
  subject_id uuid NOT NULL,
  package_id uuid NOT NULL,
  changes integer NOT NULL CHECK (changes > 0),
  suspended boolean NOT NULL,
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (subject_id,package_id)
);

CREATE TABLE content.video_work_decision (
  id uuid PRIMARY KEY,
  subject_id uuid NOT NULL,
  actor_id uuid,
  principal_id uuid,
  operation text NOT NULL CHECK (operation IN ('publish','withdraw','moderate','restrict')),
  details jsonb NOT NULL,
  decided_at timestamptz NOT NULL,
  CHECK (substring(uuid_send(id) FROM 11 FOR 2)=substring(uuid_send(subject_id) FROM 11 FOR 2))
);
CREATE INDEX video_work_decision_actor ON content.video_work_decision (actor_id,id);
CREATE INDEX video_work_decision_principal ON content.video_work_decision (principal_id,id);
CREATE INDEX video_work_decision_work ON content.video_work_decision (subject_id,id DESC);

-- Each row is a release of one immutable package into one audience. Releases may
-- overlap. A featured replacement closes the old interval at the new start.
CREATE TABLE content.video_publication (
  id uuid PRIMARY KEY,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  package_id uuid NOT NULL,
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
CREATE INDEX video_publication_package ON content.video_publication (subject_id,package_id,id DESC);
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
CREATE INDEX video_job_home_due ON content.video_job ((route >> 4),available_at,package_id);

-- Current Post head only. The document node key is JSON-quoted to preserve every
-- accepted string, including control characters, without Postgres text coercion.
CREATE TABLE content.post_video (
  route integer NOT NULL,
  thread_id uuid NOT NULL,
  post_id uuid NOT NULL,
  revision_id uuid NOT NULL,
  node_key text COLLATE "C" NOT NULL,
  ordinal integer NOT NULL CHECK (ordinal >= 0),
  citation jsonb NOT NULL,
  subject_id uuid GENERATED ALWAYS AS ((citation->>'subjectId')::uuid) STORED NOT NULL,
  concealed boolean NOT NULL,
  suspended boolean NOT NULL DEFAULT false,
  PRIMARY KEY (route, post_id, node_key),
  UNIQUE (route, revision_id, ordinal),
  FOREIGN KEY (route, thread_id, post_id, revision_id)
    REFERENCES content.revision (route, thread_id, post_id, revision_id)
);
CREATE INDEX post_video_appearances ON content.post_video (subject_id, revision_id DESC, (-ordinal) DESC)
  WHERE NOT concealed AND NOT suspended;

-- A revision change retires the previous set before the command inserts the
-- new one. Keep reversible deletion local to the restore window. The terminal
-- transition also runs for moderator, bulk and account erasure.
CREATE FUNCTION content.retire_post_videos() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.head_revision_id <> OLD.head_revision_id OR NEW.author_erased OR
     (NEW.availability = 'erased' AND (NEW.deleted_at IS NULL OR NEW.purge_started_at IS NOT NULL)) THEN
    DELETE FROM content.post_video WHERE route = OLD.route AND post_id = OLD.post_id;
  ELSIF NEW.availability <> OLD.availability OR NEW.visibility <> OLD.visibility THEN
    UPDATE content.post_video
    SET suspended = NEW.availability <> 'available' OR NEW.visibility <> 'published'
    WHERE route = NEW.route AND post_id = NEW.post_id;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER post_retire_videos
AFTER UPDATE OF head_revision_id, availability, visibility, author_erased, purge_started_at ON content.post
FOR EACH ROW EXECUTE FUNCTION content.retire_post_videos();

-- A music submission and its bounded chunks share their owner's home. Neither
-- the catalogue facts nor an accepted review give direct access to the bytes.
CREATE TABLE content.music_submission (
    deleted_at timestamptz,
  id uuid PRIMARY KEY,
  route integer NOT NULL CHECK (route = get_byte(uuid_send(id),10)*256 + get_byte(uuid_send(id),11)),
  owner_id uuid NOT NULL CHECK (route = get_byte(uuid_send(owner_id),10)*256 + get_byte(uuid_send(owner_id),11)),
  contributor_principal uuid,
  recording_id uuid NOT NULL,
  version_id uuid NOT NULL,
  draft jsonb NOT NULL,
  state text NOT NULL DEFAULT 'uploading' CHECK (state IN ('uploading','pending','published','rejected')),
  next_index integer NOT NULL DEFAULT 0 CHECK (next_index BETWEEN 0 AND 171),
  details jsonb,
  created_at timestamptz NOT NULL,
  reviewed_at timestamptz,
  reviewed_by uuid,
  reviewer_principal uuid,
  CHECK (state NOT IN ('pending','published') OR (details IS NOT NULL AND next_index > 0)),
  CHECK (state <> 'published' OR reviewed_at IS NOT NULL)
);
CREATE INDEX music_mine ON content.music_submission (owner_id,id DESC) WHERE deleted_at IS NULL;
CREATE INDEX music_reserved ON content.music_submission (owner_id,id) WHERE deleted_at IS NULL AND state IN ('uploading','pending','published');
CREATE INDEX music_review ON content.music_submission (id DESC) WHERE deleted_at IS NULL AND state='pending';
CREATE INDEX music_published ON content.music_submission (id DESC) WHERE deleted_at IS NULL AND state='published';
CREATE INDEX music_recording ON content.music_submission (recording_id,id DESC) WHERE deleted_at IS NULL AND state='published';
CREATE UNIQUE INDEX music_version ON content.music_submission (version_id) WHERE deleted_at IS NULL AND state='published';
CREATE INDEX music_contributor ON content.music_submission (contributor_principal,id) WHERE contributor_principal IS NOT NULL;
CREATE INDEX music_reviewer ON content.music_submission (reviewed_by,id) WHERE reviewed_by IS NOT NULL;
CREATE INDEX music_principal ON content.music_submission (reviewer_principal,id) WHERE reviewer_principal IS NOT NULL;

CREATE TABLE content.music_chunk (
  submission_id uuid NOT NULL REFERENCES content.music_submission(id) ON DELETE CASCADE,
  part_index integer NOT NULL CHECK (part_index BETWEEN 0 AND 170),
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 393216),
  PRIMARY KEY (submission_id,part_index)
);

-- migrate:down
DROP TABLE content.music_chunk, content.music_submission;
DROP TRIGGER post_retire_videos ON content.post;
DROP FUNCTION content.retire_post_videos();
DROP TABLE content.post_video;
DROP TABLE content.video_job, content.video_decision, content.video_publication,
  content.video_directory, content.video_work_decision, content.video_work_policy, content.video_timeline, content.video_playlist,
  content.video_part, content.video_submission, content.video_quota;
