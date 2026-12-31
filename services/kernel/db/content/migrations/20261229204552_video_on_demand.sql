-- migrate:up
-- A private submission is also the immutable storage namespace for one encode.
-- Rights, catalogue selection and byte identity are frozen when the owner seals it.
CREATE TABLE content.video_submission (
  deleted_at timestamptz,
  id uuid PRIMARY KEY,
  route integer NOT NULL CHECK (route = get_byte(uuid_send(id),10)*256 + get_byte(uuid_send(id),11)),
  owner_id uuid,
  contributor_principal uuid,
  playlist_bytes bigint NOT NULL DEFAULT 0 CHECK (playlist_bytes >= 0),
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
CREATE INDEX video_submission_contributor ON content.video_submission (contributor_principal,id) WHERE contributor_principal IS NOT NULL;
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
  resumed_at timestamptz,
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
CREATE INDEX music_expiry ON content.music_submission ((route >> 4),COALESCE(resumed_at,created_at),id)
  WHERE deleted_at IS NULL AND state='uploading';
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
  object_id uuid NOT NULL UNIQUE,
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 393216),
  PRIMARY KEY (submission_id,part_index)
);

-- Shared file custody and the pre-release Drive schema.
-- Quotas are product data. A null account selects the default for one category.
CREATE TABLE content.file_policy_rule (
  account_id uuid, category text NOT NULL,
  mode text NOT NULL CHECK(mode IN ('observe','warn','enforce')),
  limit_bytes bigint CHECK(limit_bytes BETWEEN 0 AND 9007199254740991),
  limit_files integer CHECK(limit_files >= 0),
  UNIQUE NULLS NOT DISTINCT (category,account_id),
  CHECK (mode='observe' OR limit_bytes IS NOT NULL OR limit_files IS NOT NULL)
);
CREATE INDEX file_policy_account ON content.file_policy_rule(account_id,category) WHERE account_id IS NOT NULL;
INSERT INTO content.file_policy_rule(category,mode,limit_bytes,limit_files) VALUES
  ('drive','enforce',21474836480,NULL), ('music','enforce',NULL,128),
  ('video','enforce',549755813888,NULL), ('save','enforce',8589934592,128),
  ('game','enforce',107374182400,NULL), ('model','enforce',53687091200,NULL),
  ('package','enforce',53687091200,NULL);
CREATE FUNCTION content.file_policy(p_account uuid, p_category text)
RETURNS TABLE(mode text,limit_bytes bigint,limit_files integer) LANGUAGE sql STABLE AS $$
 SELECT COALESCE(r.mode,'observe'),r.limit_bytes,r.limit_files FROM (VALUES(1)) d(dummy)
 LEFT JOIN LATERAL (SELECT * FROM content.file_policy_rule f WHERE f.category=p_category
   AND (f.account_id=p_account OR f.account_id IS NULL) ORDER BY f.account_id NULLS LAST LIMIT 1) r ON true
$$;

-- The resource holds the current owner once, including after a transfer or hidden revision.
CREATE TABLE content.file_resource (
  route int NOT NULL, category text NOT NULL, resource_id uuid NOT NULL,
  owner_kind text NOT NULL, owner_id uuid NOT NULL, visible boolean NOT NULL DEFAULT true,
  used_bytes bigint NOT NULL DEFAULT 0 CHECK(used_bytes>=0),
  physical_bytes bigint NOT NULL DEFAULT 0 CHECK(physical_bytes>=0),
  reserved_bytes bigint NOT NULL DEFAULT 0 CHECK(reserved_bytes>=0),
  files bigint NOT NULL DEFAULT 0 CHECK(files>=0),
  reserved_files bigint NOT NULL DEFAULT 0 CHECK(reserved_files>=0),
  PRIMARY KEY(route,category,resource_id)
);
CREATE INDEX file_resource_erasure ON content.file_resource (owner_kind, owner_id);

CREATE INDEX file_resource_owner ON content.file_resource(owner_kind,owner_id,category,resource_id,route)
 WHERE visible AND (files>0 OR reserved_files>0 OR reserved_bytes>0);
CREATE TABLE content.file_binding (
  route int NOT NULL, source text NOT NULL, id uuid NOT NULL, category text NOT NULL,
  resource_id uuid NOT NULL, contributor_id uuid,
  used_bytes bigint NOT NULL CHECK(used_bytes>=0), physical_bytes bigint NOT NULL CHECK(physical_bytes>=0),
  reserved_bytes bigint NOT NULL CHECK(reserved_bytes>=0), files int NOT NULL CHECK(files>=0),
  reserved_files int NOT NULL CHECK(reserved_files>=0),
  PRIMARY KEY(route,source,id)
);
CREATE INDEX file_binding_contributor ON content.file_binding(contributor_id,route,source,id) WHERE contributor_id IS NOT NULL;
CREATE INDEX file_binding_resource ON content.file_binding(route,category,resource_id,source,id);
CREATE TABLE content.file_usage (
  owner_kind text NOT NULL, owner_id uuid NOT NULL, category text NOT NULL, stripe int NOT NULL,
  used_bytes bigint NOT NULL DEFAULT 0 CHECK(used_bytes>=0),
  physical_bytes bigint NOT NULL DEFAULT 0 CHECK(physical_bytes>=0),
  reserved_bytes bigint NOT NULL DEFAULT 0 CHECK(reserved_bytes>=0),
  files bigint NOT NULL DEFAULT 0 CHECK(files>=0),
  reserved_files bigint NOT NULL DEFAULT 0 CHECK(reserved_files>=0),
  resources bigint NOT NULL DEFAULT 0 CHECK(resources>=0),
  PRIMARY KEY(owner_kind,owner_id,category,stripe)
);
CREATE TABLE content.file_contribution (
  contributor_id uuid NOT NULL,category text NOT NULL,files bigint NOT NULL DEFAULT 0 CHECK(files>=0),
  used_bytes bigint NOT NULL DEFAULT 0 CHECK(used_bytes>=0),PRIMARY KEY(contributor_id,category)
);
CREATE TABLE content.file_traffic (
  day date NOT NULL,category text NOT NULL,operation text NOT NULL,stripe int NOT NULL,
  requests bigint NOT NULL,bytes bigint NOT NULL,PRIMARY KEY(day,category,operation,stripe)
);
CREATE FUNCTION content.record_file_traffic(p_category text,p_op text,p_bytes bigint,p_route int)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO content.file_traffic VALUES ((statement_timestamp() AT TIME ZONE 'UTC')::date,p_category,p_op,p_route%128,1,p_bytes)
  ON CONFLICT(day,category,operation,stripe) DO UPDATE
   SET requests=content.file_traffic.requests+1,bytes=content.file_traffic.bytes+EXCLUDED.bytes
$$;

CREATE FUNCTION content.adjust_file_usage(p_kind text,p_owner uuid,p_category text,p_route integer,
    p_used bigint,p_physical bigint,p_reserved bigint,p_files bigint,p_held bigint,p_resources int)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE u content.file_usage; rule record;
  -- Non-account scopes observe only. Shard the public catalogue's update path.
  shard integer := CASE WHEN p_kind IN ('platform','staging') THEN p_route%128 ELSE 0 END;
BEGIN
  IF p_used=0 AND p_physical=0 AND p_reserved=0 AND p_files=0 AND p_held=0 AND p_resources=0 THEN RETURN; END IF;
  INSERT INTO content.file_usage(owner_kind,owner_id,category,stripe)
   VALUES(p_kind,p_owner,p_category,shard) ON CONFLICT (owner_kind,owner_id,category,stripe)
    DO UPDATE SET category=EXCLUDED.category;
  UPDATE content.file_usage SET used_bytes=used_bytes+p_used,physical_bytes=physical_bytes+p_physical,
    reserved_bytes=reserved_bytes+p_reserved,files=files+p_files,reserved_files=reserved_files+p_held,
    resources=resources+p_resources
   WHERE owner_kind=p_kind AND owner_id=p_owner AND category=p_category AND stripe=shard RETURNING * INTO STRICT u;
  IF p_kind='account' AND u.used_bytes=0 AND u.physical_bytes=0 AND u.reserved_bytes=0
     AND u.files=0 AND u.reserved_files=0 AND u.resources=0 THEN
    DELETE FROM content.file_usage WHERE owner_kind=p_kind AND owner_id=p_owner AND category=p_category AND stripe=shard;
    RETURN;
  END IF;
  -- Settlement of a reservation and deletion must still work after a policy reduction.
  IF p_kind='account' AND (p_used+p_reserved>0 OR p_files+p_held>0) THEN
    SELECT * INTO rule FROM content.file_policy(p_owner,p_category);
    IF rule.mode='enforce' AND
      ((p_used+p_reserved>0 AND u.used_bytes+u.reserved_bytes>rule.limit_bytes) OR
       (p_files+p_held>0 AND u.files+u.reserved_files>rule.limit_files)) THEN
      RAISE EXCEPTION 'File quota exceeded' USING ERRCODE='RZ413';
    END IF;
  END IF;
END $$;

CREATE FUNCTION content.set_file_resource(p_route int,p_category text,p_id uuid,p_kind text,p_owner uuid,p_visible boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE r content.file_resource;
BEGIN
  SELECT * INTO r FROM content.file_resource WHERE route=p_route AND category=p_category AND resource_id=p_id FOR UPDATE;
  IF NOT FOUND OR (r.owner_kind,r.owner_id,r.visible) IS NOT DISTINCT FROM (p_kind,p_owner,p_visible) THEN RETURN; END IF;
  PERFORM content.adjust_file_usage(r.owner_kind,r.owner_id,r.category,r.route,
    CASE WHEN r.visible THEN -r.used_bytes ELSE 0 END,-r.physical_bytes,-r.reserved_bytes,
    CASE WHEN r.visible THEN -r.files ELSE 0 END,-r.reserved_files,-(r.visible AND r.files>0)::int);
  PERFORM content.adjust_file_usage(p_kind,p_owner,r.category,r.route,
    CASE WHEN p_visible THEN r.used_bytes ELSE 0 END,r.physical_bytes,r.reserved_bytes,
    CASE WHEN p_visible THEN r.files ELSE 0 END,r.reserved_files,(p_visible AND r.files>0)::int);
  UPDATE content.file_resource SET owner_kind=p_kind,owner_id=p_owner,visible=p_visible
    WHERE route=p_route AND category=p_category AND resource_id=p_id;
END $$;

CREATE FUNCTION content.adjust_file_resource(p_route int,p_category text,p_id uuid,p_kind text,p_owner uuid,
  p_used bigint,p_physical bigint,p_reserved bigint,p_files int,p_held int)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE r content.file_resource;
BEGIN
  IF p_kind IS NOT NULL THEN
    INSERT INTO content.file_resource(route,category,resource_id,owner_kind,owner_id)
      VALUES(p_route,p_category,p_id,p_kind,p_owner) ON CONFLICT (route,category,resource_id)
        DO UPDATE SET category=EXCLUDED.category;
  END IF;
  UPDATE content.file_resource SET used_bytes=used_bytes+p_used,physical_bytes=physical_bytes+p_physical,
    reserved_bytes=reserved_bytes+p_reserved,files=files+p_files,reserved_files=reserved_files+p_held
    WHERE route=p_route AND category=p_category AND resource_id=p_id RETURNING * INTO STRICT r;
  PERFORM content.adjust_file_usage(r.owner_kind,r.owner_id,r.category,r.route,
    CASE WHEN r.visible THEN p_used ELSE 0 END,p_physical,p_reserved,
    CASE WHEN r.visible THEN p_files ELSE 0 END,p_held,
    CASE WHEN r.visible THEN (r.files>0)::int-(r.files-p_files>0)::int ELSE 0 END);
  IF r.files=0 AND r.physical_bytes=0 AND r.used_bytes=0 AND r.reserved_bytes=0 AND r.reserved_files=0 THEN
    DELETE FROM content.file_resource WHERE route=p_route AND category=p_category AND resource_id=p_id;
  END IF;
END $$;

CREATE FUNCTION content.adjust_file_credit(p_contributor uuid,p_category text,p_files int,p_used bigint)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_contributor IS NULL OR (p_files=0 AND p_used=0) THEN RETURN; END IF;
  INSERT INTO content.file_contribution(contributor_id,category) VALUES(p_contributor,p_category)
    ON CONFLICT (contributor_id,category) DO UPDATE SET category=EXCLUDED.category;
  UPDATE content.file_contribution SET files=files+p_files,used_bytes=used_bytes+p_used
   WHERE contributor_id=p_contributor AND category=p_category;
  DELETE FROM content.file_contribution WHERE contributor_id=p_contributor AND category=p_category AND files=0 AND used_bytes=0;
END $$;

-- Native writers project the full measured state under the file's row lock. Delta comes from
-- the prior projection, never a replayed event, count of uses or user-supplied storage owner.
CREATE FUNCTION content.set_file_usage(p_route int,p_source text,p_id uuid,p_kind text,p_owner uuid,p_category text,
  p_resource uuid,p_contributor uuid,p_used bigint,p_physical bigint,p_reserved bigint,p_files int,p_held int DEFAULT 0,
  p_track_traffic boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE b content.file_binding; prior boolean; same_resource boolean; same_credit boolean;
  empty boolean := p_used=0 AND p_physical=0 AND p_reserved=0 AND p_files=0 AND p_held=0;
BEGIN
  SELECT * INTO b FROM content.file_binding WHERE route=p_route AND source=p_source AND id=p_id FOR UPDATE;
  prior:=FOUND;
  IF p_owner IS NULL THEN
    p_kind:='staging'; p_owner:='00000000-0000-0000-0000-000000000000'; p_resource:=p_id;
  END IF;
  IF p_files=0 THEN p_contributor:=NULL; END IF;
  same_resource:=prior AND NOT empty AND b.resource_id=p_resource AND b.category=p_category;
  same_credit:=prior AND NOT empty AND b.category=p_category AND b.contributor_id IS NOT DISTINCT FROM p_contributor;
  IF prior AND NOT same_resource THEN
    PERFORM content.adjust_file_resource(p_route,b.category,b.resource_id,NULL,NULL,
      -b.used_bytes,-b.physical_bytes,-b.reserved_bytes,-b.files,-b.reserved_files);
  END IF;
  IF prior AND NOT same_credit THEN
    PERFORM content.adjust_file_credit(b.contributor_id,b.category,-b.files,-b.used_bytes);
  END IF;
  IF empty THEN
    DELETE FROM content.file_binding WHERE route=p_route AND source=p_source AND id=p_id;
  ELSE
    PERFORM content.adjust_file_resource(p_route,p_category,p_resource,p_kind,p_owner,
      p_used-CASE WHEN same_resource THEN b.used_bytes ELSE 0 END,
      p_physical-CASE WHEN same_resource THEN b.physical_bytes ELSE 0 END,
      p_reserved-CASE WHEN same_resource THEN b.reserved_bytes ELSE 0 END,
      p_files-CASE WHEN same_resource THEN b.files ELSE 0 END,
      p_held-CASE WHEN same_resource THEN b.reserved_files ELSE 0 END);
    PERFORM content.adjust_file_credit(p_contributor,p_category,
      p_files-CASE WHEN same_credit THEN b.files ELSE 0 END,p_used-CASE WHEN same_credit THEN b.used_bytes ELSE 0 END);
    INSERT INTO content.file_binding VALUES(p_route,p_source,p_id,p_category,p_resource,p_contributor,
      p_used,p_physical,p_reserved,p_files,p_held)
    ON CONFLICT(route,source,id) DO UPDATE SET category=p_category,resource_id=p_resource,contributor_id=p_contributor,
      used_bytes=p_used,physical_bytes=p_physical,reserved_bytes=p_reserved,files=p_files,reserved_files=p_held;
  END IF;
  IF p_track_traffic AND p_physical<>COALESCE(b.physical_bytes,0) THEN
    PERFORM content.record_file_traffic(COALESCE(p_category,b.category),
      CASE WHEN p_physical>COALESCE(b.physical_bytes,0) THEN 'stored' ELSE 'removed' END,
      abs(p_physical-COALESCE(b.physical_bytes,0)),p_route);
  END IF;
END $$;

-- One private object per immutable part. A failed or lost put is collectible
-- from the moment its intent commits, even when no file metadata ever commits.
CREATE TABLE content.file_object (
  id uuid PRIMARY KEY,
  route integer NOT NULL CHECK (route=get_byte(uuid_send(id),10)*256+get_byte(uuid_send(id),11)),
  owner_id uuid,
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 1048576),
  state text NOT NULL CHECK (state IN ('staged','held','retired')),
  due timestamptz,
  CHECK ((state='held')=(due IS NULL)),
  CHECK (state='held' OR owner_id IS NOT NULL)
);
CREATE INDEX file_object_owner ON content.file_object(owner_id,id) WHERE owner_id IS NOT NULL;
CREATE INDEX file_object_due ON content.file_object(due,id) WHERE due IS NOT NULL;
CREATE INDEX file_object_home_due ON content.file_object((route >> 4),due,id) WHERE due IS NOT NULL;

-- A pending object can only become visible through claimChunk. Its owning
-- metadata deletion, including FK cascades, atomically queues a physical purge.
CREATE FUNCTION content.retire_chunk() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE custodian uuid;
BEGIN
  IF TG_NARGS=1 THEN
    custodian := (to_jsonb(OLD)->>TG_ARGV[0])::uuid;
  END IF;
  UPDATE content.file_object
  SET state='retired',due=statement_timestamp(),owner_id=COALESCE(custodian,owner_id)
  WHERE id=OLD.object_id AND state='held';
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing retained file object'; END IF;
  RETURN OLD;
END;
$$;

-- Native claims and reservations use server-issued custody IDs. A catalogue
-- recording can have releases hosted by different accounts on the same route.
CREATE FUNCTION content.project_music_storage() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE n bigint; accepted boolean; uploading boolean;
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM content.set_file_usage(OLD.route,'music',OLD.id,'account',OLD.owner_id,'music',OLD.id,NULL,0,0,0,0);
    RETURN OLD;
  END IF;
  n := (NEW.draft->>'byteCount')::bigint;
  -- Retain every claimed object, even after rejection or expiry. Only live
  -- reservations and accepted files consume the account's logical quota.
  accepted := NEW.deleted_at IS NULL AND NEW.state IN ('pending','published');
  uploading := NEW.deleted_at IS NULL AND NEW.state='uploading';
  PERFORM content.set_file_usage(NEW.route,'music',NEW.id,'account',NEW.owner_id,'music',NEW.id,
    NEW.contributor_principal,
    CASE WHEN accepted THEN n ELSE 0 END,
    least(n,NEW.next_index::bigint*393216),
    CASE WHEN uploading THEN n ELSE 0 END,accepted::int,uploading::int);
  RETURN NEW;
END;
$$;
CREATE TRIGGER music_storage AFTER INSERT OR DELETE OR UPDATE OF state,next_index,contributor_principal,deleted_at
  ON content.music_submission FOR EACH ROW EXECUTE FUNCTION content.project_music_storage();

CREATE FUNCTION content.project_video_storage() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE accepted boolean;
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM content.set_file_usage(OLD.route,'video',OLD.id,'account',OLD.owner_id,'video',OLD.id,NULL,0,0,0,0);
    RETURN OLD;
  END IF;
  IF NEW.owner_id IS NULL THEN
    -- Transfer existing physical bytes to the cleanup queue without recording a new upload.
    PERFORM content.set_file_resource(NEW.route,'video',NEW.id,'staging','00000000-0000-0000-0000-000000000000',true);
    PERFORM content.set_file_usage(NEW.route,'video',NEW.id,NULL,NULL,'video',NEW.id,NULL,
      0,NEW.confirmed_bytes+NEW.playlist_bytes,0,0);
    RETURN NEW;
  END IF;
  accepted := NEW.state='ready' AND NEW.deleted_at IS NULL;
  PERFORM content.set_file_usage(NEW.route,'video',NEW.id,'account',NEW.owner_id,'video',NEW.id,
    NEW.contributor_principal,
    CASE WHEN accepted THEN NEW.confirmed_bytes ELSE 0 END,
    NEW.confirmed_bytes+NEW.playlist_bytes,
    CASE WHEN accepted OR NEW.deleted_at IS NOT NULL THEN 0 ELSE NEW.reserved_bytes END,
    accepted::int,(NEW.deleted_at IS NULL AND NOT accepted AND NEW.reserved_bytes>0)::int);
  RETURN NEW;
END;
$$;
CREATE TRIGGER video_storage
  AFTER INSERT OR DELETE OR UPDATE OF state,owner_id,contributor_principal,deleted_at,reserved_bytes,confirmed_bytes,playlist_bytes
  ON content.video_submission FOR EACH ROW EXECUTE FUNCTION content.project_video_storage();

-- Generated playlists are a platform cost, never additional user quota.
CREATE FUNCTION content.track_video_playlist() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE content.video_submission SET playlist_bytes=playlist_bytes+NEW.byte_count WHERE id=NEW.package_id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER video_playlist_storage AFTER INSERT ON content.video_playlist
  FOR EACH ROW EXECUTE FUNCTION content.track_video_playlist();

CREATE FUNCTION content.project_save_storage() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE complete boolean;
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM content.set_file_usage(OLD.route,'save',OLD.storage_id,'account',OLD.account_id,'save',OLD.storage_id,NULL,
      0,0,0,0);
    RETURN OLD;
  END IF;
  complete := NEW.state='complete' AND NOT NEW.trashed;
  PERFORM content.set_file_usage(NEW.route,'save',NEW.storage_id,'account',NEW.account_id,'save',NEW.storage_id,NULL,
    CASE WHEN complete THEN NEW.size_bytes ELSE 0 END,
    least(NEW.size_bytes,NEW.next_chunk::bigint*524288),
    CASE WHEN complete THEN 0 ELSE NEW.size_bytes END,complete::int,(NOT complete)::int);
  RETURN NEW;
END;
$$;
CREATE TRIGGER private_file_storage AFTER INSERT OR DELETE OR UPDATE OF state,next_chunk,trashed
  ON access.private_file FOR EACH ROW EXECUTE FUNCTION content.project_save_storage();

ALTER TABLE content.music_chunk ADD CONSTRAINT music_object FOREIGN KEY (object_id) REFERENCES content.file_object(id);
ALTER TABLE access.private_file_chunk ADD CONSTRAINT save_object FOREIGN KEY (object_id) REFERENCES content.file_object(id);
CREATE TRIGGER retire_music_chunk AFTER DELETE ON content.music_chunk
  FOR EACH ROW EXECUTE FUNCTION content.retire_chunk();
CREATE TRIGGER retire_save_chunk AFTER DELETE ON access.private_file_chunk
  FOR EACH ROW EXECUTE FUNCTION content.retire_chunk();

-- A proposal holds the native image against collection. Only Global adoption
-- commits shared custody. A successful prefix purge retires physical usage
-- independently of the permanent native tombstone and derivative metadata.
ALTER TABLE content.media
  ADD COLUMN wiki_adopted boolean NOT NULL DEFAULT false CHECK (
    NOT wiki_adopted OR (purpose='cover' AND claimed_at IS NOT NULL)
  ),
  ADD COLUMN wiki_credit_erased boolean NOT NULL DEFAULT false CHECK (NOT wiki_credit_erased OR wiki_adopted),
  ADD COLUMN storage_purged boolean NOT NULL DEFAULT false CHECK (NOT storage_purged OR (NOT trashed AND (erased OR state='rejected')));

CREATE FUNCTION content.project_image_storage(m content.media) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  category text := CASE m.purpose
    WHEN 'post-image' THEN 'post'
    WHEN 'manuscript-image' THEN 'book'
    WHEN 'knowledge-image' THEN 'knowledge'
    WHEN 'avatar' THEN 'avatar'
    WHEN 'cover' THEN 'wiki'
    WHEN 'realm-icon' THEN 'realm'
    WHEN 'realm-banner' THEN 'realm'
    WHEN 'zone-avatar' THEN 'zone'
    WHEN 'zone-header-artwork' THEN 'zone'
  END;
  platform constant uuid := '00000000-0000-0000-0000-000000000000';
  kind text := 'account';
  owner_id uuid;
  resource_id uuid := m.container_id;
  contributor uuid;
  physical bigint := 0;
  reserved bigint := 0;
  active boolean := true;
BEGIN
  IF category IS NULL THEN RAISE EXCEPTION 'Unknown image storage category'; END IF;
  IF NOT m.storage_purged AND m.actual_byte_count IS NOT NULL THEN
    -- At most twelve slots under the media key.
    SELECT m.actual_byte_count+COALESCE(sum(v.byte_count),0) INTO physical
    FROM content.media_variant v WHERE v.route=m.route AND v.media_id=m.media_id;
  END IF;
  IF NOT m.erased AND NOT m.collection_pending THEN
    IF m.state='reserved' THEN reserved := COALESCE(m.byte_count,0); END IF;
    IF m.claimed_at IS NOT NULL THEN
      CASE category
        WHEN 'post' THEN
          resource_id := m.claimed_item_id;
          SELECT CASE WHEN p.author_erased THEN platform ELSE p.author_account_id END,
                 p.availability='available'
          INTO owner_id,active FROM content.post p WHERE p.route=m.route AND p.post_id=resource_id;
        WHEN 'book' THEN
          SELECT CASE WHEN b.author_erased THEN platform ELSE b.author_account_id END,
                 b.availability='available'
          INTO owner_id,active FROM content.manuscript b
          WHERE b.route=m.route AND b.catalogue_id=m.container_id AND b.document_id=m.container_id;
        WHEN 'knowledge' THEN
          SELECT CASE WHEN d.account_erased THEN platform ELSE n.owner_account_id END,
                 d.deleted_at IS NULL AND d.purge_started_at IS NULL AND NOT d.purge_completed
          INTO owner_id,active FROM content.knowledge_document d
          LEFT JOIN content.knowledge_notebook n ON n.route=d.route AND n.notebook_id=d.notebook_id
          WHERE d.route=m.route AND d.document_id=m.container_id;
        WHEN 'avatar' THEN owner_id := m.container_id;
        WHEN 'realm' THEN kind := 'realm'; owner_id := m.claimed_realm_id;
        WHEN 'zone' THEN kind := 'zone'; owner_id := m.container_id;
        WHEN 'wiki' THEN
          IF m.wiki_adopted THEN
            owner_id := platform;
            IF NOT m.wiki_credit_erased THEN contributor := m.uploader_id; END IF;
          END IF;
      END CASE;
      IF owner_id=platform THEN kind := 'platform'; END IF;
    END IF;
  END IF;
  PERFORM content.set_file_usage(m.route,'image',m.media_id,kind,owner_id,category,resource_id,contributor,
    CASE WHEN owner_id IS NULL THEN 0 ELSE m.actual_byte_count END,physical,reserved,(owner_id IS NOT NULL)::int);
  IF owner_id IS NOT NULL AND NOT active THEN
    PERFORM content.set_file_resource(m.route,category,resource_id,kind,owner_id,false);
  END IF;
END $$;

CREATE FUNCTION content.sync_image_storage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM content.set_file_usage(OLD.route,'image',OLD.media_id,NULL,NULL,NULL,NULL,NULL,0,0,0,0);
  ELSE
    IF TG_OP='UPDATE' AND ((OLD.storage_purged AND NOT NEW.storage_purged)
      OR (OLD.wiki_adopted AND NOT NEW.wiki_adopted)
      OR (OLD.wiki_credit_erased AND NOT NEW.wiki_credit_erased)) THEN
      RAISE EXCEPTION 'Adoption, credit erasure and storage purge are permanent' USING ERRCODE='23514';
    END IF;
    PERFORM content.project_image_storage(NEW);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER sync_image_storage
  AFTER INSERT OR DELETE OR UPDATE OF purpose,state,byte_count,actual_byte_count,claimed_at,claimed_item_id,
    claimed_document_id,claimed_realm_id,erased,collection_pending,wiki_adopted,wiki_credit_erased,storage_purged
  ON content.media FOR EACH ROW EXECUTE FUNCTION content.sync_image_storage();

-- Recompute once per affected image, including a native batch of derivatives.
-- Cascading metadata deletion already removed the parent binding.
CREATE FUNCTION content.sync_image_variants() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE k record; m content.media;
BEGIN
  FOR k IN SELECT DISTINCT route,media_id FROM changed ORDER BY route,media_id LOOP
    SELECT * INTO m FROM content.media WHERE route=k.route AND media_id=k.media_id FOR NO KEY UPDATE;
    IF FOUND THEN PERFORM content.project_image_storage(m); END IF;
  END LOOP;
  RETURN NULL;
END $$;
CREATE FUNCTION content.guard_image_variant_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Image variants cannot change parent' USING ERRCODE='23514';
END $$;
CREATE TRIGGER image_variant_identity BEFORE UPDATE OF route,media_id ON content.media_variant
  FOR EACH ROW WHEN ((OLD.route,OLD.media_id) IS DISTINCT FROM (NEW.route,NEW.media_id))
  EXECUTE FUNCTION content.guard_image_variant_parent();
CREATE TRIGGER sync_image_variants_added AFTER INSERT ON content.media_variant
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION content.sync_image_variants();
CREATE TRIGGER sync_image_variants_removed AFTER DELETE ON content.media_variant
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION content.sync_image_variants();
CREATE TRIGGER sync_image_variants_updated AFTER UPDATE ON content.media_variant
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION content.sync_image_variants();

-- Native inventory includes text-only posts and books. Each book's opening
-- represents its entire catalogue and chapters have no separate inventory row.
CREATE TABLE content.file_inventory (
  owner_kind text NOT NULL, owner_id uuid NOT NULL, category text NOT NULL, stripe int NOT NULL,
  resources bigint NOT NULL DEFAULT 0 CHECK(resources>=0),
  PRIMARY KEY(owner_kind,owner_id,category,stripe)
);
CREATE FUNCTION content.adjust_file_inventory(p_kind text,p_owner uuid,p_category text,p_route int,p_delta int)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE shard int := CASE WHEN p_kind='platform' THEN p_route%128 ELSE 0 END;
BEGIN
  INSERT INTO content.file_inventory(owner_kind,owner_id,category,stripe)
    VALUES(p_kind,p_owner,p_category,shard) ON CONFLICT (owner_kind,owner_id,category,stripe)
      DO UPDATE SET category=EXCLUDED.category;
  UPDATE content.file_inventory SET resources=resources+p_delta
    WHERE owner_kind=p_kind AND owner_id=p_owner AND category=p_category AND stripe=shard;
  IF p_delta < 0 THEN
    DELETE FROM content.file_inventory WHERE owner_kind=p_kind AND owner_id=p_owner AND category=p_category
      AND stripe=shard AND resources=0;
  END IF;
END $$;

CREATE FUNCTION content.sync_authored_storage() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  category text := TG_ARGV[0];
  platform constant uuid := '00000000-0000-0000-0000-000000000000';
  resource_id uuid;
  kind text;
  owner_id uuid;
BEGIN
  IF TG_OP='UPDATE' AND (NEW.author_account_id,NEW.author_erased,NEW.availability)
       IS NOT DISTINCT FROM (OLD.author_account_id,OLD.author_erased,OLD.availability) THEN
    RETURN NULL;
  END IF;
  IF category='book' THEN
    IF COALESCE(NEW.document_id,OLD.document_id)<>COALESCE(NEW.catalogue_id,OLD.catalogue_id) THEN RETURN NULL; END IF;
    resource_id := COALESCE(NEW.catalogue_id,OLD.catalogue_id);
  ELSE
    resource_id := COALESCE(NEW.post_id,OLD.post_id);
  END IF;
  IF TG_OP<>'INSERT' AND OLD.availability='available' THEN
    PERFORM content.adjust_file_inventory(CASE WHEN OLD.author_erased OR COALESCE(OLD.author_account_id,platform)=platform THEN 'platform' ELSE 'account' END,
      CASE WHEN OLD.author_erased THEN platform ELSE COALESCE(OLD.author_account_id,platform) END,category,OLD.route,-1);
  END IF;
  IF TG_OP='DELETE' THEN
    PERFORM content.set_file_resource(OLD.route,category,resource_id,'platform',platform,false);
  ELSE
    kind := CASE WHEN NEW.author_erased OR COALESCE(NEW.author_account_id,platform)=platform THEN 'platform' ELSE 'account' END;
    owner_id := CASE WHEN NEW.author_erased THEN platform ELSE COALESCE(NEW.author_account_id,platform) END;
    IF NEW.availability='available' THEN
      PERFORM content.adjust_file_inventory(kind,owner_id,category,NEW.route,1);
    END IF;
    IF TG_OP='UPDATE' THEN
      PERFORM content.set_file_resource(NEW.route,category,resource_id,kind,owner_id,NEW.availability='available');
    END IF;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER sync_post_storage AFTER INSERT OR DELETE OR UPDATE OF author_account_id,author_erased,availability
  ON content.post FOR EACH ROW EXECUTE FUNCTION content.sync_authored_storage('post');
CREATE TRIGGER sync_book_storage AFTER INSERT OR DELETE OR UPDATE OF author_account_id,author_erased,availability
  ON content.manuscript FOR EACH ROW EXECUTE FUNCTION content.sync_authored_storage('book');

CREATE FUNCTION content.sync_knowledge_storage() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_id uuid;
BEGIN
  IF NOT NEW.account_erased THEN
    SELECT n.owner_account_id INTO owner_id FROM content.knowledge_notebook n
      WHERE n.route=NEW.route AND n.notebook_id=NEW.notebook_id;
  END IF;
  PERFORM content.set_file_resource(NEW.route,'knowledge',NEW.document_id,
    CASE WHEN owner_id IS NULL THEN 'platform' ELSE 'account' END,
    COALESCE(owner_id,'00000000-0000-0000-0000-000000000000'::uuid),
    NEW.deleted_at IS NULL AND NEW.purge_started_at IS NULL AND NOT NEW.purge_completed);
  RETURN NULL;
END $$;
CREATE TRIGGER sync_knowledge_storage AFTER UPDATE OF deleted_at,purge_started_at,purge_completed,account_erased,notebook_id
  ON content.knowledge_document FOR EACH ROW EXECUTE FUNCTION content.sync_knowledge_storage();

-- A project is a movable ownership boundary. Children point to it, never to an
-- employee. A personal file keeps its own resource identity across folder moves.
CREATE TABLE content.drive_node (
  id uuid PRIMARY KEY, route int NOT NULL, workspace uuid NOT NULL, parent_id uuid,
  category text NOT NULL CHECK(category IN ('game','model','package','drive')),
  kind text NOT NULL CHECK(kind IN ('folder','file','project')),
  name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 180),
  revision bigint NOT NULL DEFAULT 1, generation bigint NOT NULL DEFAULT 1,
  head_id uuid, head_bytes bigint NOT NULL DEFAULT 0, transfer_id uuid, modified_at timestamptz NOT NULL, trashed_at timestamptz,
  withdrawn_by uuid, deletion_id uuid,
  CHECK ((trashed_at IS NULL)=(withdrawn_by IS NULL) AND (trashed_at IS NULL)=(deletion_id IS NULL)),
  CHECK ((kind='file')=(head_id IS NOT NULL)),
  CHECK (head_bytes>=0 AND (kind='file')=(head_bytes>0)),
  CHECK (kind<>'project' OR (parent_id IS NULL AND category<>'drive')),
  CHECK (route=get_byte(uuid_send(id),10)*256+get_byte(uuid_send(id),11))
);
-- Both directions use the same btree. Root and named folders have an equality prefix.
CREATE INDEX drive_listing ON content.drive_node(workspace,COALESCE(parent_id,workspace),(kind='file'),lower(name) COLLATE "C",id)
 WHERE trashed_at IS NULL;
CREATE INDEX drive_modified ON content.drive_node(workspace,COALESCE(parent_id,workspace),modified_at,id) WHERE trashed_at IS NULL;
CREATE INDEX drive_size ON content.drive_node(workspace,COALESCE(parent_id,workspace),head_bytes,id) WHERE trashed_at IS NULL;
CREATE INDEX drive_search ON content.drive_node(workspace,lower(name) COLLATE "C",id) WHERE trashed_at IS NULL;
CREATE INDEX drive_parent ON content.drive_node(parent_id,id) WHERE trashed_at IS NULL;
CREATE INDEX drive_trash ON content.drive_node(withdrawn_by,workspace,trashed_at,id) WHERE trashed_at IS NOT NULL;
CREATE INDEX drive_withdrawn_owner ON content.drive_node(withdrawn_by,id) WHERE withdrawn_by IS NOT NULL;
CREATE INDEX drive_active_workspace ON content.drive_node(workspace,id) WHERE trashed_at IS NULL;
CREATE INDEX drive_workspace ON content.drive_node(workspace,id);
CREATE UNIQUE INDEX drive_sibling_name ON content.drive_node(workspace,parent_id,lower(name)) NULLS NOT DISTINCT WHERE trashed_at IS NULL;
-- An empty project is still one authored work. Versions and child folders never inflate that count.
CREATE FUNCTION content.sync_drive_inventory() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP<>'INSERT' AND OLD.kind='project' AND OLD.trashed_at IS NULL THEN
    PERFORM content.adjust_file_inventory('account',OLD.workspace,OLD.category,OLD.route,-1);
  END IF;
  IF TG_OP<>'DELETE' AND NEW.kind='project' AND NEW.trashed_at IS NULL THEN
    PERFORM content.adjust_file_inventory('account',NEW.workspace,NEW.category,NEW.route,1);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER drive_inventory AFTER INSERT OR UPDATE OF workspace,trashed_at OR DELETE ON content.drive_node
  FOR EACH ROW EXECUTE FUNCTION content.sync_drive_inventory();

CREATE VIEW content.drive_owned AS
  SELECT n.*,COALESCE(n.withdrawn_by,p.workspace,n.workspace) AS owner_id,p.id AS project_id,
    COALESCE(p.transfer_id,n.transfer_id) AS frozen,COALESCE(p.generation,0) AS project_generation
  FROM content.drive_node n LEFT JOIN content.drive_node p ON n.workspace=p.id AND p.kind='project';

CREATE TABLE content.drive_version (
  id uuid PRIMARY KEY,route int NOT NULL,file_id uuid NOT NULL,resource_id uuid NOT NULL,
  category text NOT NULL, parent_id uuid,name text NOT NULL,replacing bigint,
  owner_id uuid, contributor_id uuid,
  size_bytes bigint NOT NULL CHECK(size_bytes BETWEEN 1 AND 137438953472),
  sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL, state text NOT NULL CHECK(state IN ('staged','ready','removing','withdrawn')),
  deletion_id uuid, delivery_generation bigint NOT NULL DEFAULT 1,
  CHECK ((state='withdrawn')=(deletion_id IS NOT NULL)),
  next_index int NOT NULL DEFAULT 0, hash_state bytea,
  due timestamptz, CHECK ((state IN ('ready','withdrawn'))=(due IS NULL)), CHECK ((state='ready')=(owner_id IS NULL)),
  CHECK (route=get_byte(uuid_send(id),10)*256+get_byte(uuid_send(id),11))
);
CREATE INDEX drive_uploads ON content.drive_version(owner_id,id) WHERE state='staged';
CREATE INDEX drive_version_owner ON content.drive_version(owner_id,id) WHERE owner_id IS NOT NULL;
CREATE INDEX drive_upload_parent ON content.drive_version(parent_id,id) WHERE state='staged';
CREATE INDEX drive_versions ON content.drive_version(file_id,state,id);
CREATE INDEX drive_version_file ON content.drive_version(file_id,id);
CREATE INDEX drive_version_role ON content.drive_version(contributor_id,id) WHERE contributor_id IS NOT NULL;
CREATE INDEX drive_version_expiry ON content.drive_version(due,id) WHERE due IS NOT NULL;
CREATE INDEX drive_due_home ON content.drive_version((route >> 4),due,id) WHERE due IS NOT NULL;
CREATE INDEX drive_version_digest ON content.drive_version(file_id,sha256) WHERE state='ready';
CREATE INDEX drive_busy ON content.drive_version(resource_id,id) WHERE state IN ('staged','removing');
CREATE INDEX drive_attached ON content.drive_version(file_id,id) WHERE state<>'withdrawn';

CREATE TABLE content.drive_part (
  version_id uuid NOT NULL REFERENCES content.drive_version(id),
  part_index int NOT NULL CHECK(part_index>=0), object_id uuid UNIQUE NOT NULL REFERENCES content.file_object(id),
  owner_id uuid,PRIMARY KEY(version_id,part_index)
);
CREATE TRIGGER retire_drive_chunk AFTER DELETE ON content.drive_part
  FOR EACH ROW EXECUTE FUNCTION content.retire_chunk('owner_id');

CREATE TABLE content.drive_link (
  id uuid PRIMARY KEY,node_id uuid NOT NULL,version_id uuid, owner_id uuid NOT NULL, principal_id uuid,
  generation bigint NOT NULL, project_generation bigint NOT NULL, version_generation bigint,
  kind text NOT NULL CHECK(kind IN ('share','transfer','release')),
  state text NOT NULL CHECK(state IN ('pending','active','revoked','accepted','rejected')),
  recipient_id uuid,expires_at timestamptz, anonymous boolean NOT NULL DEFAULT false,
  release jsonb, name text NOT NULL,reviewer_id uuid,reviewed_at timestamptz,
  CHECK ((kind='release')=(recipient_id IS NULL)),CHECK(kind='transfer' OR version_id IS NOT NULL),
  CHECK ((kind='release')=(release IS NOT NULL)),CHECK(NOT anonymous OR kind='release')
);
CREATE INDEX drive_sent ON content.drive_link(owner_id,id);
CREATE INDEX drive_links_file ON content.drive_link(owner_id,node_id,id);
CREATE INDEX drive_links_version ON content.drive_link(version_id,id);
CREATE INDEX drive_links_node ON content.drive_link(node_id,id);
CREATE INDEX drive_received ON content.drive_link(recipient_id,id) WHERE recipient_id IS NOT NULL;
CREATE INDEX drive_releases ON content.drive_link(state,id) WHERE kind='release';
CREATE INDEX drive_reviewer ON content.drive_link(reviewer_id,id) WHERE reviewer_id IS NOT NULL;
CREATE INDEX drive_principal ON content.drive_link(principal_id,id) WHERE principal_id IS NOT NULL;

CREATE TABLE content.drive_clock (owner_id uuid PRIMARY KEY,seq bigint NOT NULL);
CREATE TABLE content.drive_change (
 owner_id uuid NOT NULL,seq bigint NOT NULL,node_id uuid NOT NULL,operation text NOT NULL,
 PRIMARY KEY(owner_id,seq)
);
CREATE FUNCTION content.drive_record(p_owner uuid,p_node uuid,p_op text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE s bigint;
BEGIN
 INSERT INTO content.drive_clock VALUES(p_owner,1)
   ON CONFLICT(owner_id) DO UPDATE SET seq=content.drive_clock.seq+1 RETURNING seq INTO s;
 INSERT INTO content.drive_change VALUES(p_owner,s,p_node,p_op);
 DELETE FROM content.drive_change WHERE owner_id=p_owner AND seq=s-4096;
END $$;

CREATE TABLE content.drive_balance (
  file_id uuid PRIMARY KEY, bytes bigint NOT NULL DEFAULT 0 CHECK(bytes>=0),
  physical bigint NOT NULL DEFAULT 0 CHECK(physical>=0), held bigint NOT NULL DEFAULT 0 CHECK(held>=0),
  versions int NOT NULL DEFAULT 0 CHECK(versions>=0), uploads int NOT NULL DEFAULT 0 CHECK(uploads>=0)
);
CREATE FUNCTION content.drive_meter(p_file uuid,p_resource uuid,p_category text,p_owner uuid,p_route int,p_trash boolean,
  p_track_traffic boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE b content.drive_balance;
BEGIN
  SELECT * INTO b FROM content.drive_balance WHERE file_id=p_file FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  -- Detach private bytes from a transferable project. Restore reacquires current quota.
  PERFORM content.set_file_usage(p_route,'drive',p_file,'account',p_owner,p_category,
    CASE WHEN p_trash THEN p_file ELSE p_resource END,NULL,
    CASE WHEN p_trash THEN 0 ELSE b.bytes END,b.physical,
    CASE WHEN p_trash THEN 0 ELSE b.held END,
    (NOT p_trash AND b.versions>0)::int,
    (NOT p_trash AND b.versions=0 AND b.uploads>0)::int,p_track_traffic);
  IF b.uploads=0 AND b.versions=0 THEN DELETE FROM content.drive_balance WHERE file_id=p_file; END IF;
END $$;

CREATE FUNCTION content.drive_measure() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v content.drive_version; prev bigint:=0; after_size bigint:=0; phys bigint:=0;
  before_ready int:=0; after_ready int:=0; before_held int:=0; after_held int:=0;
  custodian uuid; in_trash boolean;
  was_private boolean:=TG_OP<>'INSERT' AND OLD.state='withdrawn';
  now_private boolean:=TG_OP<>'DELETE' AND NEW.state='withdrawn';
BEGIN
  -- A withdrawn version stays with the withdrawing owner even after a file transfer.
  -- Reclassification moves physical bytes between bindings without recording new traffic.
  IF was_private OR now_private THEN
    IF now_private THEN v:=NEW; ELSE v:=OLD; END IF;
    PERFORM content.set_file_usage(v.route,'drive_version',v.id,'account',v.owner_id,v.category,v.id,NULL,0,
      CASE WHEN now_private THEN least(v.size_bytes,v.next_index::bigint*1048576) ELSE 0 END,
      0,0,0,was_private AND (now_private OR TG_OP='DELETE'));
    IF was_private AND (now_private OR TG_OP='DELETE') THEN RETURN NULL; END IF;
  END IF;
  IF TG_OP<>'INSERT' AND NOT was_private THEN
    v:=OLD; prev:=OLD.size_bytes; before_ready:=(OLD.state='ready')::int; before_held:=1-before_ready;
    phys:=-least(OLD.size_bytes,OLD.next_index::bigint*1048576);
    IF OLD.state='ready' AND OLD.contributor_id IS NOT NULL THEN
      PERFORM content.adjust_file_credit(OLD.contributor_id,OLD.category,-1,-prev);
    END IF;
  END IF;
  IF TG_OP<>'DELETE' AND NOT now_private THEN
    v:=NEW; after_size:=NEW.size_bytes; after_ready:=(NEW.state='ready')::int; after_held:=1-after_ready;
    phys:=phys+least(NEW.size_bytes,NEW.next_index::bigint*1048576);
    IF NEW.state='ready' AND NEW.contributor_id IS NOT NULL THEN
      PERFORM content.adjust_file_credit(NEW.contributor_id,NEW.category,1,after_size);
    END IF;
  END IF;
  SELECT owner_id,trashed_at IS NOT NULL INTO custodian,in_trash FROM content.drive_owned WHERE id=v.file_id;
  custodian:=COALESCE(custodian,v.owner_id);
  IF custodian IS NULL THEN RAISE EXCEPTION 'Missing drive custody'; END IF;
  INSERT INTO content.drive_balance(file_id) VALUES(v.file_id) ON CONFLICT DO NOTHING;
  UPDATE content.drive_balance SET bytes=bytes+after_size*after_ready-prev*before_ready,physical=physical+phys,
    held=held+after_size*after_held-prev*before_held,versions=versions+after_ready-before_ready,
    uploads=uploads+after_held-before_held WHERE file_id=v.file_id;
  PERFORM content.drive_meter(v.file_id,v.resource_id,v.category,custodian,v.route,COALESCE(in_trash,false),NOT (was_private OR now_private));
  RETURN NULL;
END $$;
CREATE TRIGGER drive_measure AFTER INSERT OR UPDATE OF state,next_index,contributor_id OR DELETE
 ON content.drive_version FOR EACH ROW EXECUTE FUNCTION content.drive_measure();

CREATE FUNCTION content.drive_version_json(v content.drive_version) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT CASE WHEN v.id IS NULL OR v.state<>'ready' THEN NULL ELSE
   jsonb_build_object('id',v.id,'fileId',v.file_id,'bytes',v.size_bytes,'sha256',v.sha256,'createdAt',v.created_at) END
$$;
CREATE FUNCTION content.drive_node_json(n content.drive_owned) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('id',n.id,'parentId',n.parent_id,'name',n.name,'kind',n.kind,'category',n.category,
   'projectId',n.project_id,'revision',n.revision,'modifiedAt',n.modified_at,'trashedAt',n.trashed_at,
   'version',(SELECT content.drive_version_json(v) FROM content.drive_version v WHERE v.id=n.head_id))
$$;
CREATE FUNCTION content.drive_upload_json(v content.drive_version) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('id',v.id,'parentId',v.parent_id,'name',v.name,'sha256',v.sha256,'bytes',v.size_bytes,
   'fileId',CASE WHEN v.replacing IS NULL THEN NULL ELSE v.file_id END,'nextIndex',v.next_index,'expiresAt',v.due)
$$;

-- Called only inside the native command under current principal and gate authority.
CREATE FUNCTION content.drive_require(p_owner uuid,p_id uuid,p_revision bigint DEFAULT NULL,p_frozen boolean DEFAULT false)
RETURNS content.drive_owned LANGUAGE plpgsql AS $$
DECLARE n content.drive_owned;
BEGIN
  -- A project transfer serializes with child mutation even when the child
  -- does not need an ancestor walk (trash, version retirement and sharing).
  PERFORM 1 FROM content.drive_node p JOIN content.drive_node c ON c.workspace=p.id
    WHERE c.id=p_id AND p.kind='project' AND p.workspace=p_owner FOR SHARE OF p;
  PERFORM 1 FROM content.drive_node d WHERE d.id=p_id AND (d.withdrawn_by=p_owner OR d.workspace=p_owner OR EXISTS (
      SELECT FROM content.drive_node p WHERE p.id=d.workspace AND p.kind='project' AND p.workspace=p_owner
    )) FOR UPDATE;
  SELECT * INTO n FROM content.drive_owned WHERE id=p_id AND owner_id=p_owner;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable file' USING ERRCODE='RZ404'; END IF;
  IF n.frozen IS NOT NULL AND NOT p_frozen THEN RAISE EXCEPTION 'Transfer pending' USING ERRCODE='RZ409'; END IF;
  IF p_revision IS NOT NULL AND p_revision<>n.revision THEN RAISE EXCEPTION 'Stale revision' USING ERRCODE='RZ412'; END IF;
  RETURN n;
END $$;

CREATE FUNCTION content.drive_destination(p_owner uuid,p_parent uuid,p_child uuid DEFAULT NULL)
RETURNS content.drive_owned LANGUAGE plpgsql AS $$
DECLARE parent content.drive_owned; cur content.drive_owned; remaining int:=64;
BEGIN
  IF p_parent IS NULL THEN RETURN NULL; END IF;
  parent:=content.drive_require(p_owner,p_parent);
  IF parent.kind='file' OR parent.trashed_at IS NOT NULL THEN RAISE EXCEPTION 'Invalid folder' USING ERRCODE='RZ409'; END IF;
  cur:=parent;
  LOOP
    IF cur.id=p_child OR remaining=0 THEN RAISE EXCEPTION 'Invalid nesting' USING ERRCODE='RZ409'; END IF;
    EXIT WHEN cur.parent_id IS NULL;
    remaining:=remaining-1;
    cur:=content.drive_require(p_owner,cur.parent_id);
  END LOOP;
  RETURN parent;
END $$;

CREATE FUNCTION content.drive_edit(p_owner uuid,p_op text,p_data jsonb,p_new uuid,p_at timestamptz)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE n content.drive_owned; parent content.drive_owned; dest uuid:=(p_data->>'parentId')::uuid;
 title text:=p_data->>'name'; project uuid; target uuid; episode uuid;
  home int:=get_byte(uuid_send(p_owner),10)*256+get_byte(uuid_send(p_owner),11);
BEGIN
  IF p_op IN ('folder','edit') THEN
    parent:=content.drive_destination(p_owner,dest,(p_data->>'id')::uuid);
    project:=CASE WHEN parent.kind='project' THEN dest ELSE parent.project_id END;
  END IF;
  IF p_op='folder' THEN
    IF p_data?'project' AND dest IS NOT NULL THEN RAISE EXCEPTION 'Projects require root' USING ERRCODE='RZ400'; END IF;
    INSERT INTO content.drive_node(id,route,workspace,parent_id,category,kind,name,modified_at)
      VALUES(p_new,get_byte(uuid_send(p_new),10)*256+get_byte(uuid_send(p_new),11),
        COALESCE(project,p_owner),dest,COALESCE(p_data->>'project',parent.category,'drive'),
        CASE WHEN p_data?'project' THEN 'project' ELSE 'folder' END,title,p_at);
    target:=p_new;
  ELSE
    n:=content.drive_require(p_owner,(p_data->>'id')::uuid,(p_data->>'revision')::bigint);
    target:=n.id;
    IF (p_op='restore')<>(n.trashed_at IS NOT NULL) THEN RAISE EXCEPTION 'Wrong file state' USING ERRCODE='RZ409'; END IF;
    IF p_op='edit' THEN
      IF n.project_id IS DISTINCT FROM project OR (n.kind='project' AND dest IS NOT NULL) THEN
        RAISE EXCEPTION 'Move crosses a project' USING ERRCODE='RZ409';
      END IF;
      -- Reparent only a file or an empty folder. Renaming preserves children of any size.
      IF dest IS DISTINCT FROM n.parent_id AND n.kind='folder' AND EXISTS
         (SELECT FROM content.drive_node WHERE parent_id=n.id AND trashed_at IS NULL) THEN
        RAISE EXCEPTION 'Move children first' USING ERRCODE='RZ409';
      END IF;
      UPDATE content.drive_node SET parent_id=dest,name=title,modified_at=p_at,revision=revision+1 WHERE id=target;
    ELSE
      IF p_op='restore' THEN
        IF NOT core.consume_trash(home,p_owner,'drive_node',target::text,n.deletion_id,p_at)
          THEN RAISE EXCEPTION 'Unavailable item' USING ERRCODE='RZ404'; END IF;
        PERFORM content.drive_destination(p_owner,n.parent_id,target);
      ELSIF EXISTS (SELECT FROM content.drive_node WHERE parent_id=target AND trashed_at IS NULL) OR
        EXISTS (SELECT FROM content.drive_version WHERE parent_id=target AND state='staged') OR
        EXISTS (SELECT FROM content.drive_version WHERE file_id=target AND state='staged') THEN
        RAISE EXCEPTION 'Nonempty folder or unfinished uploads' USING ERRCODE='RZ409';
      END IF;
      IF p_op='trash' THEN
        episode:=core.register_trash(home,p_owner,'drive_node',target::text,n.parent_id::text,p_at,p_new);
      END IF;
      UPDATE content.drive_node SET trashed_at=CASE WHEN p_op='trash' THEN p_at END,
        withdrawn_by=CASE WHEN p_op='trash' THEN p_owner END,deletion_id=episode,
        generation=generation+1,modified_at=p_at,revision=revision+1 WHERE id=target;
      IF n.kind='file' THEN
        PERFORM content.drive_meter(n.id,COALESCE(n.project_id,n.id),n.category,p_owner,n.route,p_op='trash');
      END IF;
    END IF;
  END IF;
  PERFORM content.drive_record(p_owner,target,CASE WHEN p_op='trash' THEN 'remove' ELSE 'update' END);
  RETURN target;
END $$;

CREATE FUNCTION content.drive_begin(p_owner uuid,p_principal uuid,p_data jsonb,p_new uuid,p_file uuid,p_at timestamptz)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE parent content.drive_owned; old_file content.drive_owned; dest uuid:=(p_data->>'parentId')::uuid;
 project uuid; rev bigint:=(p_data#>>'{replace,revision}')::bigint; item uuid;
BEGIN
  parent:=content.drive_destination(p_owner,dest);
  project:=CASE WHEN parent.kind='project' THEN dest ELSE parent.project_id END;
  IF rev IS NOT NULL THEN
    old_file:=content.drive_require(p_owner,(p_data#>>'{replace,id}')::uuid,rev);
    IF old_file.kind<>'file' OR old_file.trashed_at IS NOT NULL OR old_file.parent_id IS DISTINCT FROM dest OR
       old_file.name<>p_data->>'name' THEN RAISE EXCEPTION 'Replacement mismatch' USING ERRCODE='RZ409'; END IF;
  END IF;
  item:=COALESCE(old_file.id,p_file);
  IF EXISTS (SELECT 1 FROM content.drive_version WHERE owner_id=p_owner AND state='staged' LIMIT 1 OFFSET 31)
    THEN RAISE EXCEPTION 'Too many simultaneous transfers' USING ERRCODE='RZ409'; END IF;
  INSERT INTO content.drive_version(id,route,file_id,resource_id,category,parent_id,name,replacing,
      owner_id,contributor_id,size_bytes,sha256,created_at,state,due)
    VALUES(p_new,COALESCE(old_file.route,parent.route,get_byte(uuid_send(p_new),10)*256+get_byte(uuid_send(p_new),11)),
      item,COALESCE(project,item),COALESCE(parent.category,'drive'),dest,p_data->>'name',rev,p_owner,
      NULLIF(p_principal,p_owner),(p_data->>'bytes')::bigint,p_data->>'sha256',p_at,'staged',p_at+interval '1 day');
  RETURN p_new;
END $$;

CREATE FUNCTION content.drive_finish(p_owner uuid,p_op text,p_id uuid,p_at timestamptz)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v content.drive_version; n content.drive_owned; same uuid; project uuid;
BEGIN
  SELECT * INTO v FROM content.drive_version WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable version' USING ERRCODE='RZ404'; END IF;
  IF p_op='removeVersion' THEN
    n:=content.drive_require(p_owner,v.file_id);
    IF v.state<>'ready' OR n.head_id=v.id OR n.trashed_at IS NOT NULL THEN RAISE EXCEPTION 'Cannot retire this version' USING ERRCODE='RZ409'; END IF;
    UPDATE content.drive_version SET state='withdrawn',owner_id=p_owner,delivery_generation=delivery_generation+1,
      deletion_id=core.register_trash(get_byte(uuid_send(p_owner),10)*256+get_byte(uuid_send(p_owner),11),
        p_owner,'drive_version',p_id::text,n.id::text,p_at,NULL) WHERE id=p_id;
    PERFORM content.drive_record(p_owner,n.id,'update');
    RETURN p_id;
  END IF;
  IF v.owner_id IS DISTINCT FROM p_owner OR v.state<>'staged' THEN RAISE EXCEPTION 'Unavailable upload' USING ERRCODE='RZ404'; END IF;
  IF p_op='cancel' THEN
    UPDATE content.drive_version SET state='removing',due=p_at WHERE id=p_id;
    RETURN p_id;
  END IF;
  IF v.due<=p_at OR v.next_index<>(v.size_bytes+1048575)/1048576 OR v.hash_state IS NOT NULL THEN
    RAISE EXCEPTION 'Unverified file' USING ERRCODE='RZ409';
  END IF;
  PERFORM content.drive_destination(p_owner,v.parent_id);
  project:=CASE WHEN v.resource_id<>v.file_id THEN v.resource_id END;
  IF v.replacing IS NULL THEN
    INSERT INTO content.drive_node(id,route,workspace,parent_id,category,kind,name,head_id,head_bytes,modified_at)
     VALUES(v.file_id,v.route,COALESCE(project,p_owner),v.parent_id,v.category,'file',v.name,v.id,v.size_bytes,p_at);
  ELSE
    n:=content.drive_require(p_owner,v.file_id,v.replacing);
    IF n.trashed_at IS NOT NULL THEN RAISE EXCEPTION 'Trashed file' USING ERRCODE='RZ409'; END IF;
    SELECT id INTO same FROM content.drive_version
      WHERE file_id=v.file_id AND state='ready' AND sha256=v.sha256 AND size_bytes=v.size_bytes LIMIT 1;
    UPDATE content.drive_node SET head_id=COALESCE(same,p_id),head_bytes=v.size_bytes,revision=revision+1,modified_at=p_at WHERE id=n.id;
  END IF;
  IF same IS NULL THEN
    UPDATE content.drive_version SET state='ready',owner_id=NULL,due=NULL WHERE id=p_id;
  ELSE
    UPDATE content.drive_version SET state='removing',due=p_at WHERE id=p_id;
  END IF;
  PERFORM content.drive_record(p_owner,v.file_id,'update');
  RETURN COALESCE(same,p_id);
END $$;

CREATE FUNCTION content.drive_restore(p_owner uuid,p_kind text,p_id uuid,p_episode uuid,p_at timestamptz)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE n content.drive_owned; v content.drive_version;
  home int:=get_byte(uuid_send(p_owner),10)*256+get_byte(uuid_send(p_owner),11);
BEGIN
  IF p_kind='drive_node' THEN
    n:=content.drive_require(p_owner,p_id);
    IF n.deletion_id IS DISTINCT FROM p_episode THEN RAISE EXCEPTION 'Stale item' USING ERRCODE='RZ404'; END IF;
    RETURN content.drive_edit(p_owner,'restore',jsonb_build_object('id',p_id,'revision',n.revision),NULL,p_at);
  END IF;
  SELECT * INTO v FROM content.drive_version WHERE id=p_id AND state='withdrawn'
    AND owner_id=p_owner AND deletion_id=p_episode FOR UPDATE;
  IF NOT FOUND OR p_kind<>'drive_version' THEN RAISE EXCEPTION 'Unavailable version' USING ERRCODE='RZ404'; END IF;
  n:=content.drive_require(p_owner,v.file_id);
  IF n.trashed_at IS NOT NULL OR EXISTS(SELECT FROM content.drive_version
       WHERE file_id=n.id AND state='ready' AND sha256=v.sha256 AND size_bytes=v.size_bytes)
    THEN RAISE EXCEPTION 'Unavailable destination' USING ERRCODE='RZ409'; END IF;
  IF NOT core.consume_trash(home,p_owner,p_kind,p_id::text,p_episode,p_at)
    THEN RAISE EXCEPTION 'Unavailable version' USING ERRCODE='RZ404'; END IF;
  UPDATE content.drive_version SET state='ready',owner_id=NULL,deletion_id=NULL WHERE id=p_id;
  PERFORM content.drive_record(p_owner,n.id,'update');
  RETURN p_id;
END $$;

-- Delivery rechecks the publisher's current direct grant and terminal account
-- state at every admission. A frozen version, not a mutable file name, is shared.
CREATE FUNCTION content.drive_granted(p_account uuid,p_action text,p_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT FROM access.resource_grant WHERE route=0
   AND resource_id='00000000-0000-8000-8000-000000000000'
   AND subject_kind='identity' AND subject_id=p_account AND subject_role=''
   AND action='gate:drive_'||p_action AND valid @> p_at)
$$;
CREATE FUNCTION content.drive_live(p_account uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT FROM access.account WHERE account_id=p_account
   AND route=get_byte(uuid_send(p_account),10)*256+get_byte(uuid_send(p_account),11)
   AND state='active' AND NOT authn_fenced)
$$;

CREATE FUNCTION content.drive_link_json(l content.drive_link,p_account uuid,p_access text,p_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE n content.drive_owned; v content.drive_version; r content.file_resource; mine boolean;
BEGIN
  mine:=p_account IS NOT NULL AND p_account=l.owner_id AND p_access='owner';
  IF l.state IN ('revoked','rejected','accepted') OR l.expires_at<=p_at OR NOT content.drive_live(l.owner_id) THEN RETURN NULL; END IF;
  SELECT * INTO n FROM content.drive_owned WHERE id=l.node_id AND owner_id=l.owner_id AND trashed_at IS NULL
    AND generation=l.generation AND project_generation=l.project_generation;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF NOT mine THEN
    IF NOT content.drive_granted(l.owner_id,CASE l.kind WHEN 'release' THEN 'publish' ELSE l.kind END,p_at) THEN RETURN NULL; END IF;
    IF l.kind='release' THEN
      IF l.state='pending' THEN
        IF p_access<>'review' OR p_account IS NULL OR p_account=l.owner_id OR p_account=l.principal_id THEN RETURN NULL; END IF;
      ELSIF p_access='guest' THEN
        IF NOT l.anonymous OR NOT content.drive_granted(l.owner_id,'anonymous',p_at) THEN RETURN NULL; END IF;
      ELSIF p_access<>'download' OR p_account IS NULL THEN RETURN NULL; END IF;
    ELSIF l.recipient_id IS DISTINCT FROM p_account OR p_account IS NULL OR
       (l.kind='share' AND p_access<>'download') OR (l.kind='transfer' AND p_access<>'transfer') THEN RETURN NULL;
    END IF;
  END IF;
  IF l.version_id IS NOT NULL THEN
    SELECT * INTO v FROM content.drive_version WHERE id=l.version_id AND file_id=n.id AND state='ready'
      AND (l.kind='transfer' OR delivery_generation=l.version_generation);
    IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;
  IF l.kind='transfer' THEN
    IF n.transfer_id IS DISTINCT FROM l.id THEN RETURN NULL; END IF;
    SELECT * INTO r FROM content.file_resource WHERE route=n.route AND category=n.category AND resource_id=n.id;
  END IF;
  RETURN jsonb_build_object('id',l.id,'nodeId',n.id,'name',l.name,'kind',l.kind,'state',l.state,
    'version',content.drive_version_json(v),'transferBytes',CASE WHEN l.kind='transfer' THEN COALESCE(r.used_bytes,0) END,
    'transferFiles',CASE WHEN l.kind='transfer' THEN COALESCE(r.files,0) END,'anonymous',l.anonymous,
    'senderId',CASE WHEN l.kind<>'release' THEN l.owner_id END,'recipientId',l.recipient_id,'expiresAt',l.expires_at,'release',l.release);
END $$;

CREATE FUNCTION content.drive_offer(p_owner uuid,p_principal uuid,p_op text,p_data jsonb,p_new uuid,p_at timestamptz)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE n content.drive_owned; v content.drive_version; target uuid:=(p_data->>'recipientId')::uuid;
  expiry timestamptz:=(p_data->>'expiresAt')::timestamptz; dep uuid;
BEGIN
  IF target=p_owner OR (target IS NOT NULL AND NOT content.drive_live(target)) THEN RAISE EXCEPTION 'Invalid recipient' USING ERRCODE='RZ404'; END IF;
  IF expiry<=p_at OR expiry>p_at+interval '366 days' THEN RAISE EXCEPTION 'Invalid expiry' USING ERRCODE='RZ400'; END IF;
  IF p_op='transfer' THEN
    n:=content.drive_require(p_owner,(p_data->>'id')::uuid,(p_data->>'revision')::bigint);
    IF n.kind='folder' OR n.project_id IS NOT NULL OR n.trashed_at IS NOT NULL OR
       EXISTS (SELECT FROM content.drive_version WHERE resource_id=n.id AND state IN ('staged','removing'))
     THEN RAISE EXCEPTION 'Transfer requires a settled file or project' USING ERRCODE='RZ409'; END IF;
    UPDATE content.drive_node SET transfer_id=p_new,revision=revision+1,modified_at=p_at WHERE id=n.id;
    PERFORM content.drive_record(p_owner,n.id,'update');
  ELSE
    SELECT * INTO v FROM content.drive_version WHERE id=(p_data->>'versionId')::uuid AND state='ready' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing revision' USING ERRCODE='RZ404'; END IF;
    n:=content.drive_require(p_owner,v.file_id);
    IF n.trashed_at IS NOT NULL THEN RAISE EXCEPTION 'File is in trash' USING ERRCODE='RZ404'; END IF;
  END IF;
  IF p_op='publish' THEN
    FOR dep IN SELECT value::uuid FROM jsonb_array_elements_text(p_data->'dependencies') LOOP
      IF NOT EXISTS (SELECT FROM content.drive_link l WHERE l.id=dep AND l.kind='release' AND l.state='active'
       AND content.drive_link_json(l,p_owner,'download',p_at) IS NOT NULL)
      THEN RAISE EXCEPTION 'Unavailable dependency' USING ERRCODE='RZ409'; END IF;
    END LOOP;
  END IF;
  INSERT INTO content.drive_link(id,node_id,version_id,owner_id,principal_id,generation,project_generation,
    version_generation,kind,state,recipient_id,expires_at,anonymous,release,name)
  VALUES(p_new,n.id,COALESCE(v.id,n.head_id),p_owner,p_principal,n.generation,n.project_generation,v.delivery_generation,
    CASE WHEN p_op='publish' THEN 'release' ELSE p_op END,CASE WHEN p_op='share' THEN 'active' ELSE 'pending' END,
    target,expiry,COALESCE((p_data->>'anonymous')::boolean,false),
    CASE WHEN p_op='publish' THEN p_data-'versionId'-'rightsConfirmed'-'anonymous' END,n.name);
  RETURN p_new;
END $$;

CREATE FUNCTION content.drive_decision(p_actor uuid,p_principal uuid,p_op text,p_data jsonb,p_at timestamptz)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE n content.drive_owned; l content.drive_link; accepted boolean:=(p_data->>'accept')::boolean;
BEGIN
  SELECT * INTO l FROM content.drive_link WHERE id=(p_data->>'id')::uuid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing offer' USING ERRCODE='RZ404'; END IF;
  IF p_op IN ('review','decide') THEN
    PERFORM 1 FROM access.account WHERE account_id=l.owner_id AND state='active' AND NOT authn_fenced
      AND route=get_byte(uuid_send(l.owner_id),10)*256+get_byte(uuid_send(l.owner_id),11) FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable issuer' USING ERRCODE='RZ404'; END IF;
  END IF;
  IF p_op='review' THEN
    IF l.state<>'pending' OR l.kind<>'release' OR p_principal=l.owner_id OR p_principal=l.principal_id
       OR content.drive_link_json(l,p_actor,'review',p_at) IS NULL
       OR NOT EXISTS(SELECT FROM content.drive_version WHERE id=l.version_id AND sha256=p_data->>'sha256' AND state='ready' FOR SHARE)
    THEN RAISE EXCEPTION 'Unavailable proposal' USING ERRCODE='RZ404'; END IF;
    UPDATE content.drive_link SET state=CASE WHEN (p_data->>'approve')::boolean THEN 'active' ELSE 'rejected' END,
      reviewer_id=p_actor,reviewed_at=p_at WHERE id=l.id;
  ELSIF p_op='revoke' THEN
    IF l.owner_id<>p_actor OR l.state NOT IN ('pending','active') THEN RAISE EXCEPTION 'Unavailable offer' USING ERRCODE='RZ404'; END IF;
    UPDATE content.drive_link SET state='revoked' WHERE id=l.id;
    IF l.kind='transfer' THEN
      UPDATE content.drive_node SET transfer_id=NULL,revision=revision+1,modified_at=p_at WHERE id=l.node_id AND transfer_id=l.id;
      PERFORM content.drive_record(l.owner_id,l.node_id,'update');
    END IF;
  ELSE
    IF l.kind<>'transfer' OR l.state<>'pending' OR l.recipient_id IS DISTINCT FROM p_actor
      OR content.drive_link_json(l,p_actor,'transfer',p_at) IS NULL THEN RAISE EXCEPTION 'Unavailable transfer' USING ERRCODE='RZ404'; END IF;
    n:=content.drive_require(l.owner_id,l.node_id,NULL,true);
    IF n.transfer_id IS DISTINCT FROM l.id THEN RAISE EXCEPTION 'Stale transfer' USING ERRCODE='RZ409'; END IF;
    IF accepted THEN
      -- One aggregate moves with the root even for a large game. Generation fences
      -- all prior links, including links issued before an eventual return transfer.
      PERFORM content.set_file_resource(n.route,n.category,n.id,'account',p_actor,true);
      UPDATE content.drive_node SET workspace=p_actor,parent_id=NULL,generation=generation+1 WHERE id=n.id;
      PERFORM content.drive_record(p_actor,n.id,'reset');
    END IF;
    UPDATE content.drive_node SET transfer_id=NULL,revision=revision+1,modified_at=p_at WHERE id=n.id;
    PERFORM content.drive_record(l.owner_id,n.id,CASE WHEN accepted THEN 'reset' ELSE 'update' END);
    UPDATE content.drive_link SET state=CASE WHEN accepted THEN 'accepted' ELSE 'rejected' END WHERE id=l.id;
  END IF;
  RETURN l.id;
END $$;

-- The raw keyset advances past withheld rows without scanning for a replacement.
CREATE FUNCTION content.drive_page(p_owner uuid,p_op text,p_data jsonb,p_cursor jsonb,p_at timestamptz)
RETURNS TABLE(item jsonb,boundary jsonb) LANGUAGE plpgsql STABLE AS $$
DECLARE
  lo uuid:=COALESCE((p_cursor->>'id')::uuid,'00000000-0000-0000-0000-000000000000');
  hi uuid:=COALESCE((p_cursor->>'id')::uuid,'ffffffff-ffff-ffff-ffff-ffffffffffff');
  folder uuid:=(p_data->>'parentId')::uuid; f uuid:=(p_data->>'fileId')::uuid;
  descending_order boolean:=COALESCE(p_data->>'direction'='desc',false);
  ordering text:=COALESCE(p_data->>'sort','name');
  edge text:=p_cursor->>'key';
  q text:=lower(p_data->>'search'); queue text:=p_data->>'queue'; space uuid:=p_owner;
  scope text:=COALESCE(p_data#>>'{scope,ownerKind}','account');
  target uuid:=COALESCE((p_data#>>'{scope,ownerId}')::uuid,p_owner);
BEGIN
  IF p_op='list' THEN
    IF folder IS NOT NULL THEN
      SELECT CASE WHEN kind='project' THEN id ELSE workspace END INTO space FROM content.drive_owned
        WHERE id=folder AND owner_id=p_owner AND trashed_at IS NULL AND kind<>'file';
      IF NOT FOUND THEN RAISE EXCEPTION 'Unknown folder' USING ERRCODE='RZ404'; END IF;
    END IF;
    IF (p_data->>'trash')::boolean THEN
      IF descending_order THEN
        RETURN QUERY SELECT CASE WHEN core.trash_until(get_byte(uuid_send(p_owner),10)*256+get_byte(uuid_send(p_owner),11),
          'drive_node',n.id,n.deletion_id)>p_at THEN content.drive_node_json(n) END,jsonb_build_object('id',n.id,'key',n.trashed_at)
          FROM content.drive_owned n WHERE n.workspace=space AND n.withdrawn_by=p_owner AND n.trashed_at IS NOT NULL
            AND (n.trashed_at,n.id)<(COALESCE(edge::timestamptz,'infinity'),hi)
          ORDER BY n.trashed_at DESC,n.id DESC LIMIT 25;
      ELSE
        RETURN QUERY SELECT CASE WHEN core.trash_until(get_byte(uuid_send(p_owner),10)*256+get_byte(uuid_send(p_owner),11),
          'drive_node',n.id,n.deletion_id)>p_at THEN content.drive_node_json(n) END,jsonb_build_object('id',n.id,'key',n.trashed_at)
          FROM content.drive_owned n WHERE n.workspace=space AND n.withdrawn_by=p_owner AND n.trashed_at IS NOT NULL
            AND (n.trashed_at,n.id)>(COALESCE(edge::timestamptz,'-infinity'),lo)
          ORDER BY n.trashed_at,n.id LIMIT 25;
      END IF;
    ELSIF q IS NOT NULL THEN
      IF descending_order THEN
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',lower(n.name) COLLATE "C")
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND lower(n.name) COLLATE "C" BETWEEN q AND q||chr(1114111) AND starts_with(lower(n.name),q)
            AND (lower(n.name) COLLATE "C",n.id)<(COALESCE(edge,q||chr(1114111)),hi)
          ORDER BY lower(n.name) COLLATE "C" DESC,n.id DESC LIMIT 25;
      ELSE
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',lower(n.name) COLLATE "C")
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND lower(n.name) COLLATE "C" BETWEEN q AND q||chr(1114111) AND starts_with(lower(n.name),q)
            AND (lower(n.name) COLLATE "C",n.id)>(COALESCE(edge,q),lo)
          ORDER BY lower(n.name) COLLATE "C",n.id LIMIT 25;
      END IF;
    ELSIF ordering='modified' THEN
      IF descending_order THEN
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',n.modified_at)
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND COALESCE(n.parent_id,n.workspace)=COALESCE(folder,space)
            AND (n.modified_at,n.id)<(COALESCE(edge::timestamptz,'infinity'),hi)
          ORDER BY n.modified_at DESC,n.id DESC LIMIT 25;
      ELSE
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',n.modified_at)
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND COALESCE(n.parent_id,n.workspace)=COALESCE(folder,space)
            AND (n.modified_at,n.id)>(COALESCE(edge::timestamptz,'-infinity'),lo)
          ORDER BY n.modified_at,n.id LIMIT 25;
      END IF;
    ELSIF ordering='size' THEN
      IF descending_order THEN
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',n.head_bytes)
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND COALESCE(n.parent_id,n.workspace)=COALESCE(folder,space)
            AND (n.head_bytes,n.id)<(COALESCE(edge::bigint,9223372036854775807),hi)
          ORDER BY n.head_bytes DESC,n.id DESC LIMIT 25;
      ELSE
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',n.head_bytes)
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND COALESCE(n.parent_id,n.workspace)=COALESCE(folder,space)
            AND (n.head_bytes,n.id)>(COALESCE(edge::bigint,-1),lo)
          ORDER BY n.head_bytes,n.id LIMIT 25;
      END IF;
    ELSE
      IF descending_order THEN
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',lower(n.name) COLLATE "C",'file',n.kind='file')
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND COALESCE(n.parent_id,n.workspace)=COALESCE(folder,space)
            AND ((n.kind='file'),lower(n.name) COLLATE "C",n.id)<(COALESCE((p_cursor->>'file')::boolean,true),COALESCE(edge,repeat(chr(1114111),541)),hi)
          ORDER BY (n.kind='file') DESC,lower(n.name) COLLATE "C" DESC,n.id DESC LIMIT 25;
      ELSE
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',lower(n.name) COLLATE "C",'file',n.kind='file')
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND COALESCE(n.parent_id,n.workspace)=COALESCE(folder,space)
            AND ((n.kind='file'),lower(n.name) COLLATE "C",n.id)>(COALESCE((p_cursor->>'file')::boolean,false),COALESCE(edge,''),lo)
          ORDER BY (n.kind='file'),lower(n.name) COLLATE "C",n.id LIMIT 25;
      END IF;
    END IF;
  ELSIF p_op='versions' THEN
    IF NOT EXISTS (SELECT FROM content.drive_owned WHERE id=f AND owner_id=p_owner AND trashed_at IS NULL) THEN
      RAISE EXCEPTION 'Unavailable file' USING ERRCODE='RZ404'; END IF;
    RETURN QUERY SELECT content.drive_version_json(v),jsonb_build_object('id',v.id) FROM content.drive_version v
      WHERE v.file_id=f AND v.state='ready' AND v.id<hi ORDER BY v.id DESC LIMIT 25;
  ELSIF p_op='uploads' THEN
    RETURN QUERY SELECT CASE WHEN v.due>p_at THEN content.drive_upload_json(v) END,jsonb_build_object('id',v.id)
      FROM content.drive_version v WHERE v.owner_id=p_owner AND v.state='staged' AND v.id<hi ORDER BY v.id DESC LIMIT 25;
  ELSIF p_op='links' THEN
    RETURN QUERY WITH candidates AS MATERIALIZED (
      (SELECT l.* FROM content.drive_link l WHERE queue='sent' AND l.owner_id=p_owner
       AND (f IS NULL OR l.node_id=f) AND l.id<hi ORDER BY l.id DESC LIMIT 25)
      UNION ALL
      (SELECT l.* FROM content.drive_link l WHERE queue='received' AND l.recipient_id=p_owner AND l.id<hi ORDER BY l.id DESC LIMIT 25)
      UNION ALL
      (SELECT l.* FROM content.drive_link l WHERE queue IN ('review','published') AND l.kind='release'
       AND l.state=CASE queue WHEN 'review' THEN 'pending' ELSE 'active' END AND l.id<hi ORDER BY l.id DESC LIMIT 25)
    )
    SELECT CASE WHEN queue='review' AND (l.owner_id=(p_data->>'principal')::uuid OR l.principal_id=(p_data->>'principal')::uuid)
      THEN NULL ELSE content.drive_link_json(l,p_owner,CASE WHEN queue='sent' THEN 'owner' WHEN queue='review' THEN 'review'
          WHEN l.kind='transfer' THEN 'transfer' ELSE 'download' END,p_at) END,jsonb_build_object('id',l.id)
      FROM candidates l ORDER BY l.id DESC LIMIT 25;
  ELSIF p_op='resources' THEN
    RETURN QUERY SELECT jsonb_build_object('category',r.category,'resourceId',r.resource_id,
        'name',CASE WHEN r.category IN ('drive','game','model','package') THEN n.name END,
        'usedBytes',r.used_bytes,'physicalBytes',r.physical_bytes,'reservedBytes',r.reserved_bytes,'files',r.files,'reservedFiles',r.reserved_files),
        jsonb_build_object('id',r.resource_id,'route',r.route)
      FROM content.file_resource r LEFT JOIN content.drive_owned n ON n.id=r.resource_id AND n.owner_id=r.owner_id
       WHERE r.owner_kind=scope AND r.owner_id=target AND r.category=p_data->>'category'
       AND r.visible AND (r.files>0 OR r.reserved_files>0 OR r.reserved_bytes>0)
       AND (r.resource_id,r.route)>(lo,COALESCE((p_cursor->>'route')::int,-1))
       ORDER BY r.resource_id,r.route LIMIT 25;
  END IF;
END $$;

CREATE FUNCTION content.drive_lookup(p_owner uuid,p_access text,p_op text,p_id uuid,p_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF p_op='get' THEN
    RETURN (SELECT content.drive_node_json(n) FROM content.drive_owned n
       WHERE n.id=p_id AND n.owner_id=p_owner AND (n.trashed_at IS NULL OR
         core.trash_until(get_byte(uuid_send(p_owner),10)*256+get_byte(uuid_send(p_owner),11),
           'drive_node',n.id,n.deletion_id)>p_at));
  ELSIF p_op='version' THEN
    RETURN (SELECT content.drive_version_json(v) FROM content.drive_version v JOIN content.drive_owned n ON n.id=v.file_id
      WHERE v.id=p_id AND v.state='ready' AND n.owner_id=p_owner AND n.trashed_at IS NULL);
  ELSIF p_op='status' THEN
    RETURN (SELECT content.drive_upload_json(v) FROM content.drive_version v WHERE v.id=p_id AND v.owner_id=p_owner
      AND v.state='staged' AND v.due>p_at);
  ELSE
    RETURN (SELECT content.drive_link_json(l,p_owner,p_access,p_at) FROM content.drive_link l WHERE l.id=p_id);
  END IF;
END $$;

CREATE FUNCTION content.drive_dispose_version(p_id uuid,p_owner uuid,p_at timestamptz) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE v content.drive_version; remaining integer;
BEGIN
  SELECT * INTO v FROM content.drive_version WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN true; END IF;
  IF v.owner_id IS DISTINCT FROM p_owner AND (v.owner_id IS NOT NULL OR NOT EXISTS(SELECT FROM content.drive_owned WHERE id=v.file_id AND owner_id=p_owner))
    THEN RAISE EXCEPTION 'Drive custody changed' USING ERRCODE='RZ409'; END IF;
  DELETE FROM content.drive_link WHERE id IN (SELECT id FROM content.drive_link WHERE version_id=v.id ORDER BY id LIMIT 64);
  IF FOUND THEN RETURN false; END IF;
  remaining:=greatest(v.next_index-64,0);
  IF v.next_index>0 THEN
    UPDATE content.drive_part SET owner_id=p_owner WHERE version_id=v.id AND part_index>=remaining;
    DELETE FROM content.drive_part WHERE version_id=v.id AND part_index>=remaining;
  END IF;
  IF remaining>0 THEN
    -- Terminal work stays under the account participant. The scheduler sees scratch only.
    UPDATE content.drive_version SET next_index=remaining,hash_state=NULL,
      state=CASE WHEN state='staged' THEN 'removing' ELSE state END,
      due=CASE WHEN state IN ('staged','removing') THEN p_at END WHERE id=v.id;
    RETURN false;
  END IF;
  DELETE FROM content.drive_version WHERE id=v.id;
  RETURN true;
END $$;

CREATE FUNCTION content.drive_dispose_node(p_id uuid,p_owner uuid,p_at timestamptz) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE v uuid;
BEGIN
  PERFORM 1 FROM content.drive_node WHERE id=p_id FOR UPDATE;
  IF NOT EXISTS(SELECT FROM content.drive_owned WHERE id=p_id AND owner_id=p_owner) THEN RETURN false; END IF;
  DELETE FROM content.drive_link WHERE id IN (SELECT id FROM content.drive_link WHERE node_id=p_id ORDER BY id LIMIT 64);
  IF FOUND THEN RETURN false; END IF;
  SELECT id INTO v FROM content.drive_version WHERE file_id=p_id AND state<>'withdrawn' ORDER BY id LIMIT 1;
  IF FOUND THEN
    PERFORM content.drive_dispose_version(v,p_owner,p_at);
    RETURN false;
  END IF;
  DELETE FROM content.drive_node WHERE id=p_id;
  RETURN true;
END $$;

-- The caller holds the account terminal fence. Each pass removes a shrinking indexed prefix.
CREATE FUNCTION content.drive_erase(p_account uuid,p_at timestamptz) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE k uuid; child uuid; l content.drive_link;
BEGIN
  SELECT id INTO k FROM content.drive_version WHERE owner_id=p_account ORDER BY id LIMIT 1;
  IF FOUND THEN
    PERFORM content.drive_dispose_version(k,p_account,p_at);
    RETURN true;
  END IF;
  SELECT id INTO k FROM content.drive_node WHERE withdrawn_by=p_account ORDER BY id LIMIT 1;
  IF FOUND THEN
    PERFORM content.drive_dispose_node(k,p_account,p_at);
    RETURN true;
  END IF;
  SELECT id INTO k FROM content.drive_node WHERE workspace=p_account AND trashed_at IS NULL ORDER BY id LIMIT 1;
  IF FOUND THEN
    SELECT id INTO child FROM content.drive_node WHERE workspace=k AND trashed_at IS NULL ORDER BY id LIMIT 1;
    PERFORM content.drive_dispose_node(COALESCE(child,k),p_account,p_at);
    RETURN true;
  END IF;
  SELECT * INTO l FROM content.drive_link WHERE recipient_id=p_account ORDER BY id LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    IF l.kind='transfer' AND l.state='pending' THEN
      UPDATE content.drive_node SET transfer_id=NULL,revision=revision+1 WHERE id=l.node_id AND transfer_id=l.id;
      IF FOUND THEN PERFORM content.drive_record(l.owner_id,l.node_id,'update'); END IF;
    END IF;
    DELETE FROM content.drive_link WHERE id=l.id;
    RETURN true;
  END IF;
  DELETE FROM content.drive_link WHERE id IN (SELECT id FROM content.drive_link WHERE owner_id=p_account ORDER BY id LIMIT 64);
  IF FOUND THEN RETURN true; END IF;
  UPDATE content.drive_link SET reviewer_id=NULL WHERE id IN (SELECT id FROM content.drive_link WHERE reviewer_id=p_account ORDER BY id LIMIT 64);
  IF FOUND THEN RETURN true; END IF;
  UPDATE content.drive_link SET principal_id=NULL WHERE id IN (SELECT id FROM content.drive_link WHERE principal_id=p_account ORDER BY id LIMIT 64);
  IF FOUND THEN RETURN true; END IF;
  UPDATE content.drive_version SET contributor_id=NULL WHERE id IN (SELECT id FROM content.drive_version WHERE contributor_id=p_account ORDER BY id LIMIT 64);
  IF FOUND THEN RETURN true; END IF;
  DELETE FROM content.drive_change WHERE owner_id=p_account AND seq IN (
    SELECT seq FROM content.drive_change WHERE owner_id=p_account ORDER BY seq LIMIT 128);
  IF FOUND THEN RETURN true; END IF;
  DELETE FROM content.drive_clock WHERE owner_id=p_account;
  IF FOUND THEN RETURN true; END IF;
  DELETE FROM content.file_policy_rule WHERE account_id=p_account;
  RETURN FOUND;
END $$;

-- migrate:down
DROP TRIGGER music_storage ON content.music_submission;
DROP TRIGGER video_storage ON content.video_submission;
DROP TRIGGER video_playlist_storage ON content.video_playlist;
DROP TRIGGER private_file_storage ON access.private_file;
DROP TRIGGER retire_music_chunk ON content.music_chunk;
DROP TRIGGER retire_save_chunk ON access.private_file_chunk;
DROP TRIGGER sync_image_storage ON content.media;
DROP TRIGGER image_variant_identity ON content.media_variant;
DROP TRIGGER sync_image_variants_added ON content.media_variant;
DROP TRIGGER sync_image_variants_removed ON content.media_variant;
DROP TRIGGER sync_image_variants_updated ON content.media_variant;
DROP TRIGGER sync_post_storage ON content.post;
DROP TRIGGER sync_book_storage ON content.manuscript;
DROP TRIGGER sync_knowledge_storage ON content.knowledge_document;
DROP TRIGGER drive_inventory ON content.drive_node;
DROP TRIGGER retire_drive_chunk ON content.drive_part;
DROP TRIGGER drive_measure ON content.drive_version;
ALTER TABLE access.private_file_chunk DROP CONSTRAINT save_object;
ALTER TABLE content.music_chunk DROP CONSTRAINT music_object;
DROP FUNCTION content.drive_erase;
DROP FUNCTION content.drive_dispose_node;
DROP FUNCTION content.drive_dispose_version;
DROP FUNCTION content.drive_lookup;
DROP FUNCTION content.drive_page;
DROP FUNCTION content.drive_decision;
DROP FUNCTION content.drive_offer;
DROP FUNCTION content.drive_link_json;
DROP FUNCTION content.drive_live;
DROP FUNCTION content.drive_granted;
DROP FUNCTION content.drive_restore;
DROP FUNCTION content.drive_finish;
DROP FUNCTION content.drive_begin;
DROP FUNCTION content.drive_edit;
DROP FUNCTION content.drive_destination;
DROP FUNCTION content.drive_require;
DROP FUNCTION content.drive_upload_json;
DROP FUNCTION content.drive_node_json;
DROP FUNCTION content.drive_version_json;
DROP FUNCTION content.drive_measure;
DROP FUNCTION content.drive_meter;
DROP FUNCTION content.drive_record;
DROP FUNCTION content.sync_drive_inventory;
DROP FUNCTION content.sync_knowledge_storage;
DROP FUNCTION content.sync_authored_storage;
DROP FUNCTION content.adjust_file_inventory;
DROP FUNCTION content.guard_image_variant_parent;
DROP FUNCTION content.sync_image_variants;
DROP FUNCTION content.sync_image_storage;
DROP FUNCTION content.project_image_storage;
DROP FUNCTION content.project_save_storage;
DROP FUNCTION content.track_video_playlist;
DROP FUNCTION content.project_video_storage;
DROP FUNCTION content.project_music_storage;
DROP FUNCTION content.retire_chunk;
DROP FUNCTION content.set_file_usage;
DROP FUNCTION content.adjust_file_credit;
DROP FUNCTION content.adjust_file_resource;
DROP FUNCTION content.set_file_resource;
DROP FUNCTION content.adjust_file_usage;
DROP FUNCTION content.record_file_traffic;
DROP FUNCTION content.file_policy;
DROP VIEW content.drive_owned;
ALTER TABLE content.media DROP COLUMN wiki_credit_erased, DROP COLUMN wiki_adopted, DROP COLUMN storage_purged;
DROP TABLE content.drive_balance;
DROP TABLE content.drive_change;
DROP TABLE content.drive_clock;
DROP TABLE content.drive_link;
DROP TABLE content.drive_part;
DROP TABLE content.drive_version;
DROP TABLE content.drive_node;
DROP TABLE content.file_inventory;
DROP TABLE content.file_object;
DROP TABLE content.file_traffic;
DROP TABLE content.file_contribution;
DROP TABLE content.file_usage;
DROP TABLE content.file_binding;
DROP TABLE content.file_resource;
DROP TABLE content.file_policy_rule;
DROP TABLE content.music_chunk, content.music_submission;
DROP TRIGGER post_retire_videos ON content.post;
DROP FUNCTION content.retire_post_videos();
DROP TABLE content.post_video;
DROP TABLE content.video_job, content.video_decision, content.video_publication,
  content.video_directory, content.video_work_decision, content.video_work_policy, content.video_timeline, content.video_playlist,
  content.video_part, content.video_submission;
