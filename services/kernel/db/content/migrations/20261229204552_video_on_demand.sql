-- migrate:up
-- A private submission is also the immutable storage namespace for one encode.
-- Rights, catalogue selection and byte identity are frozen when the owner seals it.
CREATE TABLE content.video_submission (
  deleted_at timestamptz,
  id uuid PRIMARY KEY,
  route integer NOT NULL CHECK (route = get_byte(uuid_send(id),10)*256 + get_byte(uuid_send(id),11)),
  owner_id uuid,
  contributor_principal uuid,
  -- The immutable draft names a proposed occurrence. Only review records
  -- the accepted classification, which survives uploader detachment.
  gallery_holder_type text,
  gallery_purpose text CHECK (gallery_purpose IN ('trailer','gameplay')),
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
  CHECK (owner_id IS NOT NULL OR state='erased' OR gallery_purpose IS NOT NULL),
  CHECK (owner_id IS NULL OR route = get_byte(uuid_send(owner_id),10)*256 + get_byte(uuid_send(owner_id),11)),
  CHECK ((gallery_holder_type IS NULL) = (gallery_purpose IS NULL)),
  CHECK (gallery_purpose IS NULL OR deleted_at IS NULL),
  CHECK (state='erased' OR ((gallery_purpose IS NOT NULL) = (review='approved' AND draft ? 'galleryStorage'))),
  CHECK (NOT (draft ? 'galleryStorage') OR (
    subject_id IS NOT NULL AND draft->>'subjectId'=subject_id::text
    AND draft->>'context'='00000000-0000-8000-8000-000000000000'
    AND draft#>>'{galleryStorage,subjectId}' IS NOT NULL AND draft#>>'{galleryStorage,statementId}' IS NOT NULL
    AND draft @> '{"rights":{"allowEmbed":true,"retainMaster":false}}'::jsonb
    AND NOT COALESCE(plan->'tracks' @> '[{"kind":"master"}]'::jsonb,false)) IS TRUE),
  CHECK (state <> 'ready' OR (subject_id IS NOT NULL AND verified_parts = reserved_parts AND verified_parts > 0 AND digest IS NOT NULL)),
  CHECK (review <> 'approved' OR (state = 'ready' AND reviewed_at IS NOT NULL)),
  CHECK ((state IN ('draft','uploading') OR (state='ready' AND draft ? 'galleryStorage' AND review<>'approved'))
         = (expires_at IS NOT NULL))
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

-- Publication commands write only on the work home. The package stays on
-- its original route even when the Gallery takes custody.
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

-- Pricing rules contain no identities. Live selectors can change without changing a pinned quote.
CREATE TABLE content.file_charge_rule (
  revision bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  current_percent smallint NOT NULL CHECK (current_percent BETWEEN 0 AND 100),
  history_percent smallint NOT NULL CHECK (history_percent BETWEEN 0 AND 100),
  allowance_bytes bigint NOT NULL CHECK (allowance_bytes BETWEEN 0 AND 9007199254740991),
  release_target text NOT NULL CHECK (release_target IN ('owner','distribution')),
  history_target text NOT NULL CHECK (history_target IN ('owner','distribution','archive'))
);
INSERT INTO content.file_charge_rule OVERRIDING SYSTEM VALUE VALUES (0,100,100,0,'owner','owner');

CREATE TABLE content.file_charge_policy (
  category text NOT NULL CHECK (category IN ('post','book','knowledge','blog','avatar','music','video','save','drive','game','model','package')),
  scope text NOT NULL CHECK (scope IN ('default','account','resource')),
  scope_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  revision bigint GENERATED ALWAYS AS IDENTITY,
  rule_revision bigint REFERENCES content.file_charge_rule,
  PRIMARY KEY(category,scope,scope_id),
  CHECK ((scope='default')=(scope_id='00000000-0000-0000-0000-000000000000'))
);
INSERT INTO content.file_charge_policy(category,scope)
  SELECT c,'default' FROM unnest(ARRAY['post','book','knowledge','blog','avatar','music','video','save','drive','game','model','package']) c;
CREATE INDEX file_charge_account ON content.file_charge_policy(scope_id) WHERE scope='account';

CREATE FUNCTION content.file_effective_rule(p_category text,p_owner uuid,p_id uuid)
RETURNS bigint LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    (SELECT rule_revision FROM content.file_charge_policy WHERE category=p_category AND scope='resource' AND scope_id=p_id),
    (SELECT rule_revision FROM content.file_charge_policy WHERE category=p_category AND scope='account' AND scope_id=p_owner),
    (SELECT rule_revision FROM content.file_charge_policy WHERE category=p_category AND scope='default'
      AND scope_id='00000000-0000-0000-0000-000000000000'),0)
$$;
CREATE FUNCTION content.lock_charge_policy(p_category text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM content.file_charge_policy WHERE category=p_category AND scope='default'
    AND scope_id='00000000-0000-0000-0000-000000000000' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unsupported charge policy' USING ERRCODE='RZ400'; END IF;
END $$;

-- Totals for distribution and historical releases have no authority over project access or retention.
CREATE TABLE content.file_public_cost (
  stripe int PRIMARY KEY CHECK(stripe BETWEEN 0 AND 127),
  distribution_bytes bigint NOT NULL DEFAULT 0 CHECK(distribution_bytes>=0),
  archive_bytes bigint NOT NULL DEFAULT 0 CHECK(archive_bytes>=0)
);

-- A display allowance belongs to one Subject. An entry with no material needs no row.
-- Only production catalogue claims and independently approved encodes supply these dimensions.
CREATE TABLE content.file_subject_policy (
  subject_type text NOT NULL CHECK (subject_type='schema:VideoGame'),
  subject_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  revision bigint GENERATED ALWAYS AS IDENTITY,
  limit_bytes bigint NOT NULL CHECK (limit_bytes BETWEEN 0 AND 9007199254740991),
  limits jsonb NOT NULL CHECK (jsonb_typeof(limits)='object' AND
    limits ?& ARRAY['cover','screenshot','trailer','gameplay'] AND
    limits - ARRAY['cover','screenshot','trailer','gameplay'] = '{}'::jsonb),
  PRIMARY KEY (subject_type,subject_id)
);
INSERT INTO content.file_subject_policy(subject_type,limit_bytes,limits)
VALUES ('schema:VideoGame',1000000000,'{
  "cover":{"limitBytes":50000000,"limitFiles":16,"maxFileBytes":10000000},
  "screenshot":{"limitBytes":200000000,"limitFiles":64,"maxFileBytes":20000000},
  "trailer":{"limitBytes":900000000,"limitFiles":24,"maxFileBytes":900000000},
  "gameplay":{"limitBytes":500000000,"limitFiles":16,"maxFileBytes":500000000}
}'::jsonb);

CREATE FUNCTION content.file_subject_supported(p_type text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS(SELECT FROM content.file_subject_policy
     WHERE subject_type=p_type AND subject_id='00000000-0000-0000-0000-000000000000')
$$;

CREATE FUNCTION content.file_subject_limits(p_type text,p_id uuid)
RETURNS TABLE(revision bigint,default_revision bigint,overridden boolean,limit_bytes bigint,limits jsonb)
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(s.revision,d.revision),d.revision,s.revision IS NOT NULL,
    COALESCE(s.limit_bytes,d.limit_bytes),COALESCE(s.limits,d.limits)
  FROM content.file_subject_policy d LEFT JOIN content.file_subject_policy s
    ON s.subject_type=d.subject_type AND s.subject_id=p_id
  WHERE d.subject_type=p_type AND d.subject_id='00000000-0000-0000-0000-000000000000'
$$;

CREATE FUNCTION content.set_subject_limits(p_type text,p_id uuid,p_expected text,p_default text,p_settings jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE prior record; rules jsonb;
BEGIN
  IF p_id='00000000-0000-0000-0000-000000000000' OR (p_id IS NULL AND p_settings IS NULL) THEN
    RAISE EXCEPTION 'Invalid quota target' USING ERRCODE='RZ400';
  END IF;
  -- Lock the type only while editing policies. No shared write on the admission path.
  PERFORM 1 FROM content.file_subject_policy WHERE subject_type=p_type AND
    subject_id='00000000-0000-0000-0000-000000000000' FOR UPDATE;
  SELECT * INTO prior FROM content.file_subject_limits(p_type,p_id);
  IF NOT FOUND OR prior.revision::text IS DISTINCT FROM p_expected OR prior.default_revision::text IS DISTINCT FROM p_default THEN
    RAISE EXCEPTION 'Display allowance changed' USING ERRCODE='RZ409';
  END IF;
  IF p_settings IS NULL THEN
    DELETE FROM content.file_subject_policy WHERE subject_type=p_type AND subject_id=p_id;
    RETURN;
  END IF;
  SELECT jsonb_object_agg(e->>'purpose',e-'purpose') INTO rules FROM jsonb_array_elements(p_settings->'purposes') e;
  IF NOT (rules ?& ARRAY['cover','screenshot','trailer','gameplay']) THEN
    RAISE EXCEPTION 'Each purpose must occur exactly once' USING ERRCODE='RZ400';
  END IF;
  INSERT INTO content.file_subject_policy(subject_type,subject_id,limit_bytes,limits)
    VALUES(p_type,COALESCE(p_id,'00000000-0000-0000-0000-000000000000'),(p_settings->>'limitBytes')::bigint,rules)
    ON CONFLICT(subject_type,subject_id) DO UPDATE
    SET revision=DEFAULT,limit_bytes=EXCLUDED.limit_bytes,limits=EXCLUDED.limits;
END $$;

-- Update the shared limit first, then the exact purpose. No gallery traversal or aggregate scan.
CREATE TABLE content.file_subject_balance (
  subject_id uuid NOT NULL, purpose text NOT NULL CHECK (purpose IN ('total','cover','screenshot','trailer','gameplay')),
  used_bytes bigint NOT NULL DEFAULT 0 CHECK(used_bytes>=0),
  reserved_bytes bigint NOT NULL DEFAULT 0 CHECK(reserved_bytes>=0),
  files bigint NOT NULL DEFAULT 0 CHECK(files>=0), reserved_files bigint NOT NULL DEFAULT 0 CHECK(reserved_files>=0),
  PRIMARY KEY(subject_id,purpose)
);
CREATE FUNCTION content.adjust_subject_balance(p_id uuid,p_type text,p_purpose text,p_used bigint,p_reserved bigint,
  p_files bigint,p_held bigint,p_size bigint,p_enforce boolean,p_check_total boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE k text; b content.file_subject_balance; policy record; rule jsonb;
  growth boolean := p_enforce AND (p_used+p_reserved>0 OR p_files+p_held>0);
BEGIN
  IF (p_used,p_reserved,p_files,p_held)=(0,0,0,0) THEN RETURN; END IF;
  IF growth THEN
    SELECT * INTO policy FROM content.file_subject_limits(p_type,p_id);
    IF NOT FOUND OR policy.limits->p_purpose IS NULL THEN
      RAISE EXCEPTION 'Unsupported display use' USING ERRCODE='RZ400';
    END IF;
    rule:=policy.limits->p_purpose;
  END IF;
  FOREACH k IN ARRAY ARRAY['total',p_purpose] LOOP
    INSERT INTO content.file_subject_balance(subject_id,purpose) VALUES(p_id,k)
      ON CONFLICT(subject_id,purpose) DO NOTHING;
    UPDATE content.file_subject_balance SET used_bytes=used_bytes+p_used,reserved_bytes=reserved_bytes+p_reserved,
      files=files+p_files,reserved_files=reserved_files+p_held
      WHERE subject_id=p_id AND purpose=k RETURNING * INTO STRICT b;
    IF growth THEN
      IF (k='total' AND p_check_total AND b.used_bytes+b.reserved_bytes>policy.limit_bytes) OR
        (k<>'total' AND (b.used_bytes+b.reserved_bytes>(rule->>'limitBytes')::bigint
          OR b.files+b.reserved_files>(rule->>'limitFiles')::bigint OR p_size>(rule->>'maxFileBytes')::bigint)) THEN
        RAISE EXCEPTION 'Subject display allowance exceeded' USING ERRCODE='RZ413';
      END IF;
    END IF;
    IF b.used_bytes=0 AND b.reserved_bytes=0 AND b.files=0 AND b.reserved_files=0 THEN
      DELETE FROM content.file_subject_balance WHERE subject_id=p_id AND purpose=k;
    END IF;
  END LOOP;
END $$;

-- Byte and file ceilings change immediately, independently of the pinned charge calculation.
CREATE TABLE content.file_policy_rule (
  account_id uuid, category text NOT NULL CHECK(category IN
    ('drive','game','model','package','video','music','save','gallery_pending','avatar','book','knowledge','blog','post')),
  mode text NOT NULL CHECK(mode IN ('observe','warn','enforce')),
  limit_bytes bigint CHECK(limit_bytes BETWEEN 0 AND 9007199254740991),
  limit_files integer CHECK(limit_files >= 0),
  revision bigint GENERATED ALWAYS AS IDENTITY,
  UNIQUE NULLS NOT DISTINCT (category,account_id),
  CHECK (mode='observe' OR limit_bytes IS NOT NULL OR limit_files IS NOT NULL),
  CHECK (category<>'gallery_pending' OR (mode='enforce' AND limit_bytes IS NOT NULL AND limit_files IS NOT NULL)),
  CHECK (category NOT IN ('avatar','book','knowledge','blog','post') OR mode<>'enforce')
);
CREATE INDEX file_policy_account ON content.file_policy_rule(account_id,category) WHERE account_id IS NOT NULL;
INSERT INTO content.file_policy_rule(category,mode,limit_bytes,limit_files) VALUES
  ('drive','enforce',21474836480,NULL), ('music','enforce',NULL,128),
  ('video','enforce',549755813888,NULL), ('save','enforce',8589934592,128),
  ('game','enforce',107374182400,NULL), ('model','enforce',53687091200,NULL),
  ('package','enforce',53687091200,NULL), ('gallery_pending','enforce',4000000000,8),
  ('avatar','observe',NULL,NULL), ('book','observe',NULL,NULL),
  ('knowledge','observe',NULL,NULL), ('blog','observe',NULL,NULL), ('post','observe',NULL,NULL);

-- Keep the two exact probes separate. A null ceiling on an override is intentionally unlimited.
CREATE FUNCTION content.file_policy(p_account uuid, p_category text)
RETURNS TABLE(mode text,limit_bytes bigint,limit_files integer,revision bigint,default_revision bigint,overridden boolean)
LANGUAGE sql STABLE AS $$
 SELECT COALESCE(s.mode,d.mode,'observe'),
        CASE WHEN s.revision IS NOT NULL THEN s.limit_bytes ELSE d.limit_bytes END,
        CASE WHEN s.revision IS NOT NULL THEN s.limit_files ELSE d.limit_files END,
        COALESCE(s.revision,d.revision),d.revision,s.revision IS NOT NULL
 FROM (VALUES (1)) AS seed(dummy)
 LEFT JOIN content.file_policy_rule d ON d.category=p_category AND d.account_id IS NULL
 LEFT JOIN content.file_policy_rule s ON s.category=p_category AND s.account_id=p_account
$$;

CREATE FUNCTION content.set_file_policy(p_account uuid,p_category text,p_expected text,p_default text,
  p_mode text,p_limit bigint,p_files integer)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE prior record;
BEGIN
  PERFORM 1 FROM content.file_policy_rule WHERE category=p_category AND account_id IS NULL FOR UPDATE;
  IF NOT FOUND OR (p_account IS NULL AND p_mode IS NULL) THEN
    RAISE EXCEPTION 'Invalid quota target' USING ERRCODE='RZ400';
  END IF;
  SELECT * INTO STRICT prior FROM content.file_policy(p_account,p_category);
  IF prior.revision::text IS DISTINCT FROM p_expected OR prior.default_revision::text IS DISTINCT FROM p_default THEN
    RAISE EXCEPTION 'Quota policy changed' USING ERRCODE='RZ409';
  END IF;
  IF p_mode IS NULL THEN
    DELETE FROM content.file_policy_rule WHERE category=p_category AND account_id=p_account;
    RETURN;
  END IF;
  INSERT INTO content.file_policy_rule(category,account_id,mode,limit_bytes,limit_files)
    VALUES(p_category,p_account,p_mode,p_limit,p_files)
    ON CONFLICT(category,account_id) DO UPDATE SET revision=DEFAULT,
      mode=EXCLUDED.mode,limit_bytes=EXCLUDED.limit_bytes,limit_files=EXCLUDED.limit_files;
END $$;

-- The resource holds the current owner once, including after a transfer or hidden revision.
CREATE TABLE content.file_resource (
  route int NOT NULL, category text NOT NULL, resource_id uuid NOT NULL,
  owner_kind text NOT NULL, owner_id uuid NOT NULL, visible boolean NOT NULL DEFAULT true,
  used_bytes bigint NOT NULL DEFAULT 0 CHECK(used_bytes>=0),
  physical_bytes bigint NOT NULL DEFAULT 0 CHECK(physical_bytes>=0),
  reserved_bytes bigint NOT NULL DEFAULT 0 CHECK(reserved_bytes>=0),
  files bigint NOT NULL DEFAULT 0 CHECK(files>=0),
  reserved_files bigint NOT NULL DEFAULT 0 CHECK(reserved_files>=0),
  head_bytes bigint NOT NULL DEFAULT 0 CHECK(head_bytes BETWEEN 0 AND used_bytes),
  released_bytes bigint NOT NULL DEFAULT 0 CHECK(released_bytes BETWEEN 0 AND used_bytes),
  released_head_bytes bigint NOT NULL DEFAULT 0 CHECK(released_head_bytes BETWEEN 0 AND least(head_bytes,released_bytes)),
  release_generation bigint NOT NULL DEFAULT 0,
  CHECK(released_bytes-released_head_bytes<=used_bytes-head_bytes),
  charged_bytes bigint NOT NULL DEFAULT 0 CHECK(charged_bytes>=0),
  distribution_bytes bigint NOT NULL DEFAULT 0 CHECK(distribution_bytes>=0),
  archive_bytes bigint NOT NULL DEFAULT 0 CHECK(archive_bytes>=0),
  CHECK(charged_bytes+distribution_bytes+archive_bytes<=used_bytes),
  serial_id bigint GENERATED ALWAYS AS IDENTITY, pricing_epoch bigint NOT NULL DEFAULT 0,
  rule_revision bigint NOT NULL DEFAULT 0,
  undo_batch uuid, undo_revision bigint, CHECK((undo_batch IS NULL)=(undo_revision IS NULL)),
  subject_type text, purpose text,
  CHECK(owner_kind IN ('account','realm','zone','subject','platform','staging')),
  CHECK(CASE WHEN owner_kind='subject' THEN subject_type IS NOT NULL AND purpose IS NOT NULL AND
       ((category='wiki' AND purpose IN ('cover','screenshot')) OR (category='video' AND purpose IN ('trailer','gameplay')))
    ELSE subject_type IS NULL AND purpose IS NULL END),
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
  head_bytes bigint NOT NULL DEFAULT 0 CHECK(head_bytes BETWEEN 0 AND used_bytes),
  released_bytes bigint NOT NULL DEFAULT 0 CHECK(released_bytes BETWEEN 0 AND used_bytes),
  released_head_bytes bigint NOT NULL DEFAULT 0 CHECK(released_head_bytes BETWEEN 0 AND least(head_bytes,released_bytes)),
  release_generation bigint NOT NULL DEFAULT 0,
  CHECK(released_bytes-released_head_bytes<=used_bytes-head_bytes),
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
  charged_bytes bigint NOT NULL DEFAULT 0 CHECK(charged_bytes>=0),
  distribution_bytes bigint NOT NULL DEFAULT 0 CHECK(distribution_bytes>=0),
  archive_bytes bigint NOT NULL DEFAULT 0 CHECK(archive_bytes>=0),
  CHECK(charged_bytes+distribution_bytes+archive_bytes<=used_bytes),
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

CREATE FUNCTION content.adjust_file_credit(p_contributor uuid,p_category text,p_files int,p_used bigint)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_contributor IS NULL OR (p_files=0 AND p_used=0) THEN RETURN; END IF;
  INSERT INTO content.file_contribution(contributor_id,category) VALUES(p_contributor,p_category)
    ON CONFLICT (contributor_id,category) DO NOTHING;
  UPDATE content.file_contribution SET files=files+p_files,used_bytes=used_bytes+p_used
   WHERE contributor_id=p_contributor AND category=p_category;
  DELETE FROM content.file_contribution WHERE contributor_id=p_contributor AND category=p_category AND files=0 AND used_bytes=0;
END $$;

-- Limits apply immediately to growth. A calculation revision applies to new resources until
-- an administrator explicitly reviews and reprices existing resources under the same writer.
CREATE FUNCTION content.file_rule_json(p content.file_charge_rule) RETURNS jsonb
  LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT jsonb_build_object('currentPercent',(p).current_percent,'historyPercent',(p).history_percent,
    'allowanceBytes',(p).allowance_bytes,'releaseTarget',(p).release_target,'historyTarget',(p).history_target)
$$;

CREATE FUNCTION content.read_charge_rule(p_category text,p_owner uuid,p_id uuid,p_route integer)
RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE k text:=CASE WHEN p_id IS NOT NULL THEN 'resource' WHEN p_owner IS NOT NULL THEN 'account' ELSE 'default' END;
  target uuid:=COALESCE(p_id,p_owner,'00000000-0000-0000-0000-000000000000');
  selector content.file_charge_policy; effective content.file_charge_rule; inherited content.file_charge_rule;
BEGIN
  IF p_id IS NOT NULL AND NOT EXISTS (
    SELECT FROM content.file_resource WHERE route=p_route AND category=p_category AND resource_id=p_id
      AND owner_kind='account' AND owner_id=p_owner
  ) THEN RAISE EXCEPTION 'Resource unavailable' USING ERRCODE='RZ404'; END IF;
  SELECT * INTO selector FROM content.file_charge_policy WHERE category=p_category AND scope=k AND scope_id=target;
  SELECT * INTO STRICT effective FROM content.file_charge_rule
    WHERE revision=content.file_effective_rule(p_category,p_owner,p_id);
  SELECT * INTO STRICT inherited FROM content.file_charge_rule WHERE revision=CASE WHEN k='default' THEN 0
    ELSE content.file_effective_rule(p_category,CASE WHEN k='resource' THEN p_owner END,NULL) END;
  RETURN jsonb_build_object('revision',COALESCE(selector.revision,0)::text,
    'effectiveRevision',effective.revision::text,'effective',content.file_rule_json(effective),
    'inheritedRevision',inherited.revision::text,'inherited',content.file_rule_json(inherited),
    'settings',CASE WHEN selector.rule_revision IS NOT NULL THEN content.file_rule_json(effective) END);
END $$;

CREATE FUNCTION content.set_charge_rule(p_category text,p_owner uuid,p_id uuid,p_route integer,p_expected text,
  p_effective text,p_inherited text,p_settings jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE k text:=CASE WHEN p_id IS NOT NULL THEN 'resource' WHEN p_owner IS NOT NULL THEN 'account' ELSE 'default' END;
  target uuid:=COALESCE(p_id,p_owner,'00000000-0000-0000-0000-000000000000');
  next_rule bigint; current_rule jsonb;
BEGIN
  -- Advance the category tuple even for an exception, fencing concurrent stale repricing snapshots.
  UPDATE content.file_charge_policy SET rule_revision=rule_revision WHERE category=p_category AND scope='default'
    AND scope_id='00000000-0000-0000-0000-000000000000';
  IF NOT FOUND THEN RAISE EXCEPTION 'Unsupported charge policy' USING ERRCODE='RZ400'; END IF;
  IF p_id IS NOT NULL THEN
    PERFORM 1 FROM content.file_resource WHERE route=p_route AND category=p_category AND resource_id=p_id
      AND owner_kind='account' AND owner_id=p_owner FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Resource unavailable' USING ERRCODE='RZ404'; END IF;
  END IF;
  current_rule:=content.read_charge_rule(p_category,p_owner,p_id,p_route);
  IF (current_rule->>'revision',current_rule->>'effectiveRevision',current_rule->>'inheritedRevision')
     IS DISTINCT FROM (p_expected,p_effective,p_inherited) THEN
    RAISE EXCEPTION 'Charge policy changed' USING ERRCODE='RZ409';
  END IF;
  IF p_settings IS NOT NULL THEN
    IF p_category NOT IN ('drive','game','model','package') AND
       (p_settings->>'releaseTarget'<>'owner' OR p_settings->>'historyTarget'<>'owner'
         OR p_settings->>'historyPercent'<>p_settings->>'currentPercent') THEN
      RAISE EXCEPTION 'This product has no release or version pricing' USING ERRCODE='RZ400';
    END IF;
    INSERT INTO content.file_charge_rule(current_percent,history_percent,allowance_bytes,release_target,history_target)
    VALUES((p_settings->>'currentPercent')::smallint,(p_settings->>'historyPercent')::smallint,
      (p_settings->>'allowanceBytes')::bigint,p_settings->>'releaseTarget',p_settings->>'historyTarget')
    RETURNING revision INTO next_rule;
  END IF;
  INSERT INTO content.file_charge_policy(category,scope,scope_id,rule_revision)
    VALUES(p_category,k,target,next_rule)
    ON CONFLICT(category,scope,scope_id) DO UPDATE SET revision=DEFAULT,rule_revision=EXCLUDED.rule_revision;
END $$;

-- Four disjoint quantities suffice, even for a project with many releases and many files.
-- Round the account portion once per root after removing sponsored releases.
CREATE FUNCTION content.file_quote(r content.file_resource,p_revision bigint)
RETURNS TABLE(charged bigint,distribution bigint,archive bigint)
LANGUAGE plpgsql STABLE AS $$
DECLARE p content.file_charge_rule; h bigint; past bigint; published_history bigint;
BEGIN
  IF p_revision=0 THEN RETURN QUERY SELECT r.used_bytes,0::bigint,0::bigint; RETURN; END IF;
  SELECT * INTO STRICT p FROM content.file_charge_rule WHERE revision=p_revision;
  h:=r.head_bytes; past:=r.used_bytes-h; published_history:=r.released_bytes-r.released_head_bytes;
  distribution:=0; archive:=0;
  IF p.release_target='distribution' THEN
    distribution:=r.released_head_bytes; h:=h-r.released_head_bytes;
  END IF;
  IF p.history_target='archive' THEN
    archive:=published_history; past:=past-published_history;
  ELSIF p.history_target='distribution' THEN
    distribution:=distribution+published_history; past:=past-published_history;
  END IF;
  charged:=greatest(0,ceil((h::numeric*p.current_percent+past::numeric*p.history_percent)/100)::bigint-p.allowance_bytes);
  RETURN NEXT;
END $$;

-- Only account resources can change their charge policy. Give each supported
-- preview and undo scope an equality prefix before its serial range.
CREATE INDEX file_reprice_category ON content.file_resource(category,serial_id) WHERE owner_kind='account';
CREATE INDEX file_reprice_account ON content.file_resource(owner_id,category,serial_id) WHERE owner_kind='account';
CREATE INDEX file_reprice_batch ON content.file_resource(undo_batch,category,serial_id)
 WHERE owner_kind='account' AND undo_batch IS NOT NULL;
CREATE INDEX file_reprice_batch_account ON content.file_resource(undo_batch,owner_id,category,serial_id)
 WHERE owner_kind='account' AND undo_batch IS NOT NULL;

-- File usage is one row per owner/category except for the striped platform and staging totals.
CREATE FUNCTION content.adjust_file_usage(p_kind text,p_owner uuid,p_category text,p_route integer,
    p_used bigint,p_physical bigint,p_reserved bigint,p_files bigint,p_held bigint,p_resources int,
    p_charged bigint,p_distribution bigint,p_archive bigint,p_enforce boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE u content.file_usage; rule record;
  shard int:=CASE WHEN p_kind IN ('platform','staging') THEN p_route%128 ELSE 0 END;
BEGIN
  IF (p_used,p_physical,p_reserved,p_files,p_held,p_resources,p_charged,p_distribution,p_archive)=(0,0,0,0,0,0,0,0,0)
    THEN RETURN;
  END IF;
  INSERT INTO content.file_usage(owner_kind,owner_id,category,stripe)
    VALUES(p_kind,p_owner,p_category,shard)
    ON CONFLICT(owner_kind,owner_id,category,stripe) DO NOTHING;
  UPDATE content.file_usage SET used_bytes=used_bytes+p_used,physical_bytes=physical_bytes+p_physical,
    reserved_bytes=reserved_bytes+p_reserved,files=files+p_files,reserved_files=reserved_files+p_held,
    charged_bytes=charged_bytes+p_charged,distribution_bytes=distribution_bytes+p_distribution,
    archive_bytes=archive_bytes+p_archive,resources=resources+p_resources
    WHERE owner_kind=p_kind AND owner_id=p_owner AND category=p_category AND stripe=shard RETURNING * INTO STRICT u;
  IF u.used_bytes=0 AND u.physical_bytes=0 AND u.reserved_bytes=0 AND u.files=0 AND u.reserved_files=0 AND u.resources=0 THEN
    DELETE FROM content.file_usage WHERE owner_kind=p_kind AND owner_id=p_owner AND category=p_category AND stripe=shard;
    RETURN;
  END IF;
  IF p_enforce AND p_kind='account' AND (p_charged+p_reserved>0 OR p_files+p_held>0) THEN
    SELECT * INTO STRICT rule FROM content.file_policy(p_owner,p_category);
    -- Trashed proposals release live quota but continue to consume protected storage.
    -- Apply a separate retained-byte backstop only to new reservations, never to review or erasure.
    IF p_category='gallery_pending' AND p_reserved>0 AND rule.mode='enforce'
       AND u.physical_bytes+u.reserved_bytes>rule.limit_bytes*4 THEN
      RAISE EXCEPTION 'Pending display storage exceeded' USING ERRCODE='RZ413';
    END IF;
    IF rule.mode='enforce' AND
      ((p_charged+p_reserved>0 AND u.charged_bytes+u.reserved_bytes>rule.limit_bytes) OR
       (p_files+p_held>0 AND u.files+u.reserved_files>rule.limit_files)) THEN
      RAISE EXCEPTION 'File quota exceeded' USING ERRCODE='RZ413';
    END IF;
  END IF;
END $$;

-- Both live mutations and reviewed reclassification settle through this function. The caller
-- holds the one resource lock. Effects and their exact previous measurements commit together.
CREATE FUNCTION content.settle_file_resource(b content.file_resource,r content.file_resource,p_enforce boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE changed boolean:=(b.owner_kind,b.owner_id) IS DISTINCT FROM (r.owner_kind,r.owner_id);
  was int:=b.visible::int; now_live int:=r.visible::int;
  prev bigint:=b.used_bytes*was; amount bigint:=r.used_bytes*now_live;
  old_files bigint:=b.files*was; live_files bigint:=r.files*now_live;
  old_count int:=(old_files>0)::int; live_count int:=(live_files>0)::int;
  d bigint; a bigint;
BEGIN
  IF changed THEN
    r.rule_revision:=CASE WHEN r.owner_kind='account' THEN content.file_effective_rule(r.category,r.owner_id,r.resource_id) ELSE 0 END;
    r.undo_batch:=NULL; r.undo_revision:=NULL;
  END IF;
  IF NOT r.visible THEN
    r.charged_bytes:=0; r.distribution_bytes:=0; r.archive_bytes:=0;
  ELSIF r.rule_revision=0 THEN
    r.charged_bytes:=r.used_bytes; r.distribution_bytes:=0; r.archive_bytes:=0;
  ELSIF (b.visible,b.rule_revision,b.used_bytes,b.head_bytes,b.released_bytes,b.released_head_bytes)
        IS DISTINCT FROM (r.visible,r.rule_revision,r.used_bytes,r.head_bytes,r.released_bytes,r.released_head_bytes) THEN
    SELECT charged,distribution,archive INTO STRICT r.charged_bytes,r.distribution_bytes,r.archive_bytes
      FROM content.file_quote(r,r.rule_revision);
  END IF;
  IF r.owner_kind='subject' AND NOT changed AND b.purpose=r.purpose THEN
    PERFORM content.adjust_subject_balance(r.owner_id,r.subject_type,r.purpose,amount-prev,r.reserved_bytes-b.reserved_bytes,
      live_files-old_files,r.reserved_files-b.reserved_files,amount+r.reserved_bytes,p_enforce);
  ELSE
    IF b.owner_kind='subject' THEN
      PERFORM content.adjust_subject_balance(b.owner_id,b.subject_type,b.purpose,-prev,-b.reserved_bytes,
        -old_files,-b.reserved_files,0,false);
    END IF;
    IF r.owner_kind='subject' THEN
      PERFORM content.adjust_subject_balance(r.owner_id,r.subject_type,r.purpose,amount,r.reserved_bytes,
        live_files,r.reserved_files,amount+r.reserved_bytes,p_enforce,
        changed OR amount+r.reserved_bytes>prev+b.reserved_bytes);
    END IF;
  END IF;

  IF changed THEN
    PERFORM content.adjust_file_usage(b.owner_kind,b.owner_id,b.category,b.route,
      -prev,-b.physical_bytes,-b.reserved_bytes,-old_files,-b.reserved_files,-old_count,
      -b.charged_bytes,-b.distribution_bytes,-b.archive_bytes,false);
    PERFORM content.adjust_file_usage(r.owner_kind,r.owner_id,r.category,r.route,
      amount,r.physical_bytes,r.reserved_bytes,live_files,r.reserved_files,live_count,
      r.charged_bytes,r.distribution_bytes,r.archive_bytes,p_enforce);
  ELSE
    PERFORM content.adjust_file_usage(r.owner_kind,r.owner_id,r.category,r.route,
      amount-prev,r.physical_bytes-b.physical_bytes,r.reserved_bytes-b.reserved_bytes,
      live_files-old_files,r.reserved_files-b.reserved_files,live_count-old_count,
      r.charged_bytes-b.charged_bytes,r.distribution_bytes-b.distribution_bytes,r.archive_bytes-b.archive_bytes,p_enforce);
  END IF;
  d:=r.distribution_bytes-b.distribution_bytes; a:=r.archive_bytes-b.archive_bytes;
  IF d<>0 OR a<>0 THEN
    INSERT INTO content.file_public_cost(stripe) VALUES(r.route%128) ON CONFLICT DO NOTHING;
    UPDATE content.file_public_cost SET distribution_bytes=distribution_bytes+d,archive_bytes=archive_bytes+a
      WHERE stripe=r.route%128;
  END IF;
  -- A measured project keeps its pricing and undo history even when its last
  -- child moves into private recovery. Detached children have their own IDs.
  IF r.files=0 AND r.physical_bytes=0 AND r.used_bytes=0 AND r.reserved_bytes=0 AND r.reserved_files=0
     AND NOT (r.category IN ('game','model','package') AND EXISTS (
       SELECT FROM content.drive_node n WHERE n.id=r.resource_id AND n.route=r.route AND n.kind='project'
     )) THEN
    DELETE FROM content.file_resource WHERE route=r.route AND category=r.category AND resource_id=r.resource_id;
    IF r.category NOT IN ('game','model','package','drive') THEN
      DELETE FROM content.file_charge_policy WHERE category=r.category AND scope='resource' AND scope_id=r.resource_id;
    END IF;
    RETURN;
  END IF;
  UPDATE content.file_resource SET owner_kind=r.owner_kind,owner_id=r.owner_id,visible=r.visible,
    subject_type=r.subject_type,purpose=r.purpose,used_bytes=r.used_bytes,physical_bytes=r.physical_bytes,
    reserved_bytes=r.reserved_bytes,files=r.files,reserved_files=r.reserved_files,
    head_bytes=r.head_bytes,released_bytes=r.released_bytes,released_head_bytes=r.released_head_bytes,
    release_generation=r.release_generation,rule_revision=r.rule_revision,charged_bytes=r.charged_bytes,
    distribution_bytes=r.distribution_bytes,archive_bytes=r.archive_bytes,pricing_epoch=pricing_epoch+1,
    undo_batch=r.undo_batch,undo_revision=r.undo_revision
    WHERE route=r.route AND category=r.category AND resource_id=r.resource_id;
END $$;
CREATE FUNCTION content.set_file_resource(p_route int,p_category text,p_id uuid,p_kind text,p_owner uuid,
  p_visible boolean,p_generation bigint DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE b content.file_resource; r content.file_resource;
BEGIN
  SELECT * INTO b FROM content.file_resource WHERE route=p_route AND category=p_category AND resource_id=p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF (b.owner_kind,b.owner_id,b.visible,b.release_generation) IS NOT DISTINCT FROM
    (p_kind,p_owner,p_visible,COALESCE(p_generation,b.release_generation)) THEN RETURN; END IF;
  r:=b; r.owner_kind:=p_kind; r.owner_id:=p_owner; r.visible:=p_visible;
  IF p_kind<>'subject' THEN r.subject_type:=NULL; r.purpose:=NULL; END IF;
  -- The former owner's releases cannot survive a transfer or revive on a later return.
  IF p_generation IS NOT NULL AND p_generation<>b.release_generation THEN
    r.released_bytes:=0; r.released_head_bytes:=0; r.release_generation:=p_generation;
  END IF;
  PERFORM content.settle_file_resource(b,r,true);
END $$;

CREATE FUNCTION content.reprice_file_resource(p_route integer,p_category text,p_id uuid,p_revision bigint,p_batch uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE b content.file_resource; r content.file_resource;
BEGIN
  SELECT * INTO STRICT b FROM content.file_resource WHERE route=p_route AND category=p_category AND resource_id=p_id FOR UPDATE;
  IF b.owner_kind<>'account' OR NOT b.visible OR b.files=0 OR b.reserved_bytes>0 OR b.reserved_files>0 THEN
    RAISE EXCEPTION 'Resource is not settled' USING ERRCODE='RZ409';
  END IF;
  r:=b; r.rule_revision:=p_revision; r.undo_batch:=p_batch;
  r.undo_revision:=CASE WHEN p_batch IS NOT NULL THEN b.rule_revision END;
  -- As with lowering a limit, preserve the accepted data. Only subsequent growth is restricted.
  PERFORM content.settle_file_resource(b,r,false);
END $$;

-- Substitute one source measurement under its aggregate lock. A moved binding detaches first.
-- Prior generations no longer contribute released bytes to the transferred root.
CREATE FUNCTION content.adjust_file_resource(b content.file_binding,m content.file_binding,p_kind text,p_owner uuid,
  p_type text,p_purpose text,p_enforce boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE k content.file_binding; prior content.file_resource; r content.file_resource;
BEGIN
  IF m.id IS NOT NULL THEN k:=m; ELSE k:=b; END IF;
  SELECT * INTO prior FROM content.file_resource WHERE route=k.route AND category=k.category AND resource_id=k.resource_id FOR UPDATE;
  IF NOT FOUND THEN
    IF b.id IS NOT NULL THEN RAISE EXCEPTION 'Missing file resource'; END IF;
    INSERT INTO content.file_resource(route,category,resource_id,owner_kind,owner_id,subject_type,purpose,
      release_generation,rule_revision)
    VALUES(k.route,k.category,k.resource_id,p_kind,p_owner,p_type,p_purpose,m.release_generation,
      CASE WHEN p_kind='account' AND k.category<>'gallery_pending'
        THEN content.file_effective_rule(k.category,p_owner,k.resource_id) ELSE 0 END)
    ON CONFLICT DO NOTHING RETURNING * INTO prior;
    IF NOT FOUND THEN
      SELECT * INTO STRICT prior FROM content.file_resource WHERE route=k.route AND category=k.category
        AND resource_id=k.resource_id FOR UPDATE;
    END IF;
  END IF;
  r:=prior;
  IF b.id IS NOT NULL THEN
    r.used_bytes:=r.used_bytes-b.used_bytes; r.physical_bytes:=r.physical_bytes-b.physical_bytes;
    r.reserved_bytes:=r.reserved_bytes-b.reserved_bytes; r.files:=r.files-b.files;
    r.reserved_files:=r.reserved_files-b.reserved_files; r.head_bytes:=r.head_bytes-b.head_bytes;
    IF b.release_generation=r.release_generation THEN
      r.released_bytes:=r.released_bytes-b.released_bytes;
      r.released_head_bytes:=r.released_head_bytes-b.released_head_bytes;
    END IF;
  END IF;
  IF m.id IS NOT NULL THEN
    IF m.release_generation<>r.release_generation THEN
      IF r.released_bytes<>0 OR r.released_head_bytes<>0 THEN RAISE EXCEPTION 'Stale release generation'; END IF;
      r.release_generation:=m.release_generation;
    END IF;
    IF p_kind='subject' OR prior.owner_kind IN ('subject','staging') OR p_kind='staging' THEN
      r.owner_kind:=p_kind; r.owner_id:=p_owner; r.subject_type:=p_type; r.purpose:=p_purpose;
    END IF;
    r.used_bytes:=r.used_bytes+m.used_bytes; r.physical_bytes:=r.physical_bytes+m.physical_bytes;
    r.reserved_bytes:=r.reserved_bytes+m.reserved_bytes; r.files:=r.files+m.files;
    r.reserved_files:=r.reserved_files+m.reserved_files; r.head_bytes:=r.head_bytes+m.head_bytes;
    r.released_bytes:=r.released_bytes+m.released_bytes;
    r.released_head_bytes:=r.released_head_bytes+m.released_head_bytes;
  END IF;
  IF r IS DISTINCT FROM prior THEN PERFORM content.settle_file_resource(prior,r,p_enforce); END IF;
END $$;

CREATE FUNCTION content.set_file_usage(p_route int,p_source text,p_id uuid,p_kind text,p_owner uuid,p_category text,
  p_resource uuid,p_contributor uuid,p_used bigint,p_physical bigint,p_reserved bigint,p_files int,p_held int DEFAULT 0,
  p_track_traffic boolean DEFAULT true,p_head bigint DEFAULT NULL,p_released bigint DEFAULT 0,
  p_released_head bigint DEFAULT 0,p_generation bigint DEFAULT 0,p_enforce boolean DEFAULT true,
  p_subject_type text DEFAULT NULL,p_purpose text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE b content.file_binding; m content.file_binding; same_resource boolean; same_credit boolean;
  empty boolean:=(p_used,p_physical,p_reserved,p_files,p_held)=(0,0,0,0,0);
BEGIN
  SELECT * INTO b FROM content.file_binding WHERE route=p_route AND source=p_source AND id=p_id FOR UPDATE;
  IF NOT FOUND AND empty THEN RETURN; END IF;
  IF p_owner IS NULL THEN
    p_kind:='staging'; p_owner:='00000000-0000-0000-0000-000000000000'; p_resource:=p_id;
  END IF;
  IF p_files=0 THEN p_contributor:=NULL; END IF;
  IF NOT empty THEN
    m:=ROW(p_route,p_source,p_id,p_category,p_resource,p_contributor,p_used,p_physical,p_reserved,p_files,p_held,
      COALESCE(p_head,p_used),p_released,p_released_head,p_generation)::content.file_binding;
  END IF;
  same_resource:=b.id IS NOT NULL AND NOT empty AND b.resource_id=p_resource AND b.category=p_category;
  same_credit:=b.id IS NOT NULL AND NOT empty AND b.category=p_category AND b.contributor_id IS NOT DISTINCT FROM p_contributor;
  IF b.id IS NOT NULL AND NOT same_resource THEN
    PERFORM content.adjust_file_resource(b,NULL,NULL,NULL,NULL,NULL,false);
  END IF;
  IF b.id IS NOT NULL AND NOT same_credit THEN
    PERFORM content.adjust_file_credit(b.contributor_id,b.category,-b.files,-b.used_bytes);
  END IF;
  IF empty THEN
    DELETE FROM content.file_binding WHERE route=p_route AND source=p_source AND id=p_id;
  ELSE
    PERFORM content.adjust_file_resource(CASE WHEN same_resource THEN b END,m,p_kind,p_owner,p_subject_type,p_purpose,p_enforce);
    PERFORM content.adjust_file_credit(p_contributor,p_category,
      p_files-CASE WHEN same_credit THEN b.files ELSE 0 END,p_used-CASE WHEN same_credit THEN b.used_bytes ELSE 0 END);
    IF b IS DISTINCT FROM m THEN
      INSERT INTO content.file_binding SELECT m.*
      ON CONFLICT(route,source,id) DO UPDATE SET category=EXCLUDED.category,resource_id=EXCLUDED.resource_id,
        contributor_id=EXCLUDED.contributor_id,used_bytes=EXCLUDED.used_bytes,physical_bytes=EXCLUDED.physical_bytes,
        reserved_bytes=EXCLUDED.reserved_bytes,files=EXCLUDED.files,reserved_files=EXCLUDED.reserved_files,
        head_bytes=EXCLUDED.head_bytes,released_bytes=EXCLUDED.released_bytes,
        released_head_bytes=EXCLUDED.released_head_bytes,release_generation=EXCLUDED.release_generation;
    END IF;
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
DECLARE ready boolean; proposal boolean;
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM content.set_file_usage(OLD.route,'video',OLD.id,NULL,NULL,'video',OLD.id,NULL,0,0,0,0);
    RETURN OLD;
  END IF;
  IF NEW.state='erased' THEN
    -- Transfer existing physical bytes to the cleanup queue without recording a new upload.
    PERFORM content.set_file_usage(NEW.route,'video',NEW.id,NULL,NULL,'video',NEW.id,NULL,
      0,NEW.confirmed_bytes+NEW.playlist_bytes,0,0);
    RETURN NEW;
  END IF;
  IF NEW.gallery_purpose IS NOT NULL THEN
    PERFORM content.set_file_usage(NEW.route,'video',NEW.id,'subject',
      (NEW.draft#>>'{galleryStorage,subjectId}')::uuid,'video',NEW.id,NEW.contributor_principal,
      NEW.confirmed_bytes,NEW.confirmed_bytes+NEW.playlist_bytes,0,1,
      p_subject_type=>NEW.gallery_holder_type,p_purpose=>NEW.gallery_purpose);
    RETURN NEW;
  END IF;
  ready := NEW.state='ready' AND NEW.deleted_at IS NULL;
  proposal := NEW.draft ? 'galleryStorage';
  PERFORM content.set_file_usage(NEW.route,'video',NEW.id,'account',NEW.owner_id,
    CASE WHEN proposal THEN 'gallery_pending' ELSE 'video' END,NEW.id,
    CASE WHEN NOT proposal THEN NEW.contributor_principal END,
    CASE WHEN ready THEN NEW.confirmed_bytes ELSE 0 END,
    NEW.confirmed_bytes+NEW.playlist_bytes,
    CASE WHEN ready OR NEW.deleted_at IS NOT NULL THEN 0 ELSE NEW.reserved_bytes END,
    ready::int,(NEW.deleted_at IS NULL AND NOT ready AND NEW.reserved_bytes>0)::int);
  RETURN NEW;
END;
$$;
CREATE TRIGGER video_storage
  AFTER INSERT OR DELETE OR UPDATE OF state,owner_id,contributor_principal,gallery_purpose,deleted_at,reserved_bytes,confirmed_bytes,playlist_bytes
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
DECLARE complete boolean; reserved boolean;
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM content.set_file_usage(OLD.route,'save',OLD.storage_id,'account',OLD.account_id,'save',OLD.storage_id,NULL,
      0,0,0,0);
    RETURN OLD;
  END IF;
  complete := NEW.state='complete' AND NOT NEW.trashed;
  -- Recovery keeps the full reservation, even for a discounted save. Irreversible
  -- expiry releases it on the first page while remaining chunks stay measured.
  reserved := NEW.trashed OR NEW.state='uploading';
  PERFORM content.set_file_usage(NEW.route,'save',NEW.storage_id,'account',NEW.account_id,'save',NEW.storage_id,NULL,
    CASE WHEN complete THEN NEW.size_bytes ELSE 0 END,
    least(NEW.size_bytes,NEW.next_chunk::bigint*524288),
    CASE WHEN reserved THEN NEW.size_bytes ELSE 0 END,complete::int,reserved::int,
    p_enforce=>NOT NEW.trashed AND NEW.state<>'expiring');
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
  ADD COLUMN wiki_subject_type text,
  ADD COLUMN wiki_purpose text CHECK (wiki_purpose IN ('cover','screenshot')),
  ADD COLUMN wiki_active boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT wiki_subject_use CHECK (
    (wiki_subject_type IS NULL AND wiki_purpose IS NULL AND NOT wiki_active) OR
    (wiki_subject_type IS NOT NULL AND wiki_purpose IS NOT NULL AND wiki_adopted)
  ),
  ADD COLUMN wiki_credit_erased boolean NOT NULL DEFAULT false CHECK (NOT wiki_credit_erased OR wiki_adopted),
  ADD COLUMN storage_purged boolean NOT NULL DEFAULT false CHECK (NOT storage_purged OR (NOT trashed AND (erased OR state='rejected')));

CREATE INDEX media_blog_erasure ON content.media(route,container_id,media_id)
  WHERE purpose='blog-image' AND NOT storage_purged;

-- Only the two current Global selections can have an active Subject use.
-- Historical custody must never turn a replacement into a history scan.
CREATE INDEX media_wiki_active ON content.media(route,container_id,media_id) WHERE wiki_active;

CREATE FUNCTION content.project_image_storage(m content.media, p_enforce boolean DEFAULT true) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  category text := CASE m.purpose
    WHEN 'post-image' THEN 'post'
    WHEN 'manuscript-image' THEN 'book'
    WHEN 'knowledge-image' THEN 'knowledge'
    WHEN 'blog-image' THEN 'blog'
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
        WHEN 'blog' THEN
          -- Private drafts and recoverable revisions stay in Page custody until permanent erasure.
          SELECT p.owner_id INTO STRICT owner_id FROM content.blog_article a
          JOIN content.page p USING(route,page_id)
          WHERE a.route=m.route AND a.article_id=m.container_id;
        WHEN 'avatar' THEN owner_id := m.container_id;
        WHEN 'realm' THEN kind := 'realm'; owner_id := m.claimed_realm_id;
        WHEN 'zone' THEN kind := 'zone'; owner_id := m.container_id;
        WHEN 'wiki' THEN
          IF m.wiki_adopted THEN
            IF NOT m.wiki_credit_erased THEN contributor := m.uploader_id; END IF;
            IF m.wiki_subject_type IS NOT NULL THEN
              -- A crop, a language variant and a gallery entry may all select one native image.
              -- Withdrawn images still have physical custody, but consume no logical allowance.
              active := m.wiki_active AND NOT m.taken_down;
              PERFORM content.set_file_usage(m.route,'image',m.media_id,'subject',m.container_id,'wiki',
                m.media_id,contributor,CASE WHEN active THEN m.actual_byte_count ELSE 0 END,
                physical,0,active::int,p_subject_type=>m.wiki_subject_type,p_purpose=>m.wiki_purpose,
                p_enforce=>active AND p_enforce);
              RETURN;
            END IF;
            owner_id := platform;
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
    -- A type correction or the loss of a cover does not add bytes to this holder.
    -- A new cover wins over an existing gallery use and must pass the cover limits.
    PERFORM content.project_image_storage(NEW, TG_OP='INSERT' OR NOT (
      OLD.wiki_active AND NOT OLD.taken_down AND OLD.container_id=NEW.container_id
      AND OLD.actual_byte_count=NEW.actual_byte_count
      AND (OLD.wiki_purpose=NEW.wiki_purpose OR NEW.wiki_purpose='screenshot')
    ));
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER sync_image_storage
  AFTER INSERT OR DELETE OR UPDATE OF purpose,state,byte_count,actual_byte_count,claimed_at,claimed_item_id,
    claimed_document_id,claimed_realm_id,erased,collection_pending,taken_down,wiki_adopted,
    wiki_subject_type,wiki_purpose,wiki_active,wiki_credit_erased,storage_purged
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
  IF TG_OP='DELETE' AND OLD.kind='project' THEN
    -- Terminal disposal has drained every attached file and reservation.
    DELETE FROM content.file_resource WHERE route=OLD.route AND category=OLD.category AND resource_id=OLD.id
      AND files=0 AND physical_bytes=0 AND used_bytes=0 AND reserved_bytes=0 AND reserved_files=0;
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
  -- Release links can repeat. An old counter loses effect immediately when either owner generation changes.
  release_count bigint NOT NULL DEFAULT 0 CHECK(release_count>=0),
  release_file_generation bigint NOT NULL DEFAULT 0, release_project_generation bigint NOT NULL DEFAULT 0,
  CHECK(release_count=0 OR state='ready'),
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
  CHECK ((kind='release')=(release IS NOT NULL)),CHECK(NOT anonymous OR kind='release'),
  CHECK (expires_at IS NULL OR kind='share')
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
  released_bytes bigint NOT NULL DEFAULT 0 CHECK(released_bytes BETWEEN 0 AND bytes),
  release_file_generation bigint NOT NULL DEFAULT 0, release_project_generation bigint NOT NULL DEFAULT 0,
  versions int NOT NULL DEFAULT 0 CHECK(versions>=0), uploads int NOT NULL DEFAULT 0 CHECK(uploads>=0)
);
CREATE FUNCTION content.drive_meter(n content.drive_owned,p_track_traffic boolean,p_enforce boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  b content.drive_balance;
  h content.drive_version;
  live boolean:=n.trashed_at IS NULL;
  project boolean:=live AND n.project_id IS NOT NULL;
BEGIN
  SELECT * INTO b FROM content.drive_balance WHERE file_id=n.id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  -- Reselecting a retained digest changes the head without creating a ready version.
  -- During terminal erasure the head itself may already be gone.
  IF live AND n.head_id IS NOT NULL THEN
    SELECT * INTO h FROM content.drive_version WHERE id=n.head_id AND file_id=n.id AND state='ready';
  END IF;
  -- Detach private bytes from a transferable project. Restore reacquires current quota.
  PERFORM content.set_file_usage(n.route,'drive',n.id,'account',n.owner_id,n.category,
    CASE WHEN project THEN n.project_id ELSE n.id END,NULL,
    CASE WHEN live THEN b.bytes ELSE 0 END,b.physical,
    CASE WHEN live THEN b.held ELSE 0 END,
    (live AND b.versions>0)::int,(live AND b.versions=0 AND b.uploads>0)::int,p_track_traffic,
    COALESCE(h.size_bytes,0),
    CASE WHEN live AND b.release_file_generation=n.generation AND b.release_project_generation=n.project_generation
         THEN b.released_bytes ELSE 0 END,
    CASE WHEN h.release_count>0 AND h.release_file_generation=n.generation AND h.release_project_generation=n.project_generation
         THEN h.size_bytes ELSE 0 END,
    CASE WHEN project THEN n.project_generation ELSE n.generation END,p_enforce);
  IF b.uploads=0 AND b.versions=0 AND b.physical=0 THEN DELETE FROM content.drive_balance WHERE file_id=n.id; END IF;
END $$;

CREATE FUNCTION content.drive_measure() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v content.drive_version; prev bigint:=0; after_size bigint:=0; phys bigint:=0;
  before_ready int:=0; after_ready int:=0; before_held int:=0; after_held int:=0;
  n content.drive_owned;
  release_delta bigint:=0;
  was_private boolean:=TG_OP<>'INSERT' AND OLD.state='withdrawn';
  now_private boolean:=TG_OP<>'DELETE' AND NEW.state='withdrawn';
BEGIN
  -- A withdrawn version stays with the withdrawing owner even after a file transfer.
  -- Reclassification moves physical bytes between bindings without recording new traffic.
  IF was_private OR now_private THEN
    IF now_private THEN v:=NEW; ELSE v:=OLD; END IF;
    PERFORM content.set_file_usage(v.route,'drive_version',v.id,'account',v.owner_id,v.category,v.id,NULL,0,
      CASE WHEN now_private THEN least(v.size_bytes,v.next_index::bigint*1048576) ELSE 0 END,
      0,0,0,was_private AND (now_private OR TG_OP='DELETE'),p_enforce=>false);
    IF was_private AND (now_private OR TG_OP='DELETE') THEN RETURN NULL; END IF;
  END IF;
  IF TG_OP<>'INSERT' AND NOT was_private THEN
    v:=OLD; prev:=OLD.size_bytes; before_ready:=(OLD.state='ready')::int; before_held:=(OLD.state='staged')::int;
    phys:=-least(OLD.size_bytes,OLD.next_index::bigint*1048576);
  END IF;
  IF TG_OP<>'DELETE' AND NOT now_private THEN
    v:=NEW; after_size:=NEW.size_bytes; after_ready:=(NEW.state='ready')::int; after_held:=(NEW.state='staged')::int;
    phys:=phys+least(NEW.size_bytes,NEW.next_index::bigint*1048576);
  END IF;
  IF before_ready<>after_ready OR OLD.contributor_id IS DISTINCT FROM NEW.contributor_id THEN
    IF before_ready=1 AND OLD.contributor_id IS NOT NULL THEN
      PERFORM content.adjust_file_credit(OLD.contributor_id,OLD.category,-1,-prev);
    END IF;
    IF after_ready=1 AND NEW.contributor_id IS NOT NULL THEN
      PERFORM content.adjust_file_credit(NEW.contributor_id,NEW.category,1,after_size);
    END IF;
  END IF;
  -- Scrubbing credit or adding another release of the same version cannot change usage.
  IF TG_OP='UPDATE' AND OLD.state=NEW.state AND OLD.next_index=NEW.next_index AND
     (OLD.release_count>0,OLD.release_file_generation,OLD.release_project_generation)=
     (NEW.release_count>0,NEW.release_file_generation,NEW.release_project_generation) THEN RETURN NULL; END IF;

  -- Appending and disposing scratch do not pass through drive_require. Protect
  -- a replacement's head against a concurrent completion or release decision.
  -- A staged upload already fences transfer and trash at its destination.
  IF TG_OP<>'INSERT' AND OLD.state IN ('staged','removing') AND (TG_OP='DELETE' OR NEW.state<>'ready') THEN
    IF OLD.state='removing' AND v.resource_id<>v.file_id THEN
      PERFORM 1 FROM content.drive_node WHERE id=v.resource_id FOR SHARE;
    END IF;
    IF v.replacing IS NOT NULL THEN
      PERFORM 1 FROM content.drive_node WHERE id=v.file_id FOR SHARE;
    END IF;
  END IF;
  SELECT * INTO n FROM content.drive_owned WHERE id=v.file_id;
  IF NOT FOUND THEN
    -- A new file has a reservation before the first head creates a node.
    IF v.owner_id IS NULL THEN RAISE EXCEPTION 'Missing drive custody'; END IF;
    n.id:=v.file_id; n.route:=v.route; n.owner_id:=v.owner_id; n.category:=v.category;
    n.generation:=1; n.project_generation:=0; n.project_id:=NULLIF(v.resource_id,v.file_id);
    IF n.project_id IS NOT NULL THEN
      SELECT generation INTO STRICT n.project_generation FROM content.drive_node WHERE id=n.project_id;
    END IF;
  END IF;
  IF before_ready=1 AND OLD.release_count>0 AND OLD.release_file_generation=n.generation AND
     OLD.release_project_generation=n.project_generation THEN release_delta:=-prev; END IF;
  IF after_ready=1 AND NEW.release_count>0 AND NEW.release_file_generation=n.generation AND
     NEW.release_project_generation=n.project_generation THEN release_delta:=release_delta+after_size; END IF;
  INSERT INTO content.drive_balance(file_id) VALUES(v.file_id) ON CONFLICT DO NOTHING;
  UPDATE content.drive_balance SET bytes=bytes+after_size*after_ready-prev*before_ready,physical=physical+phys,
    held=held+after_size*after_held-prev*before_held,versions=versions+after_ready-before_ready,
    released_bytes=release_delta+CASE WHEN release_file_generation=n.generation AND release_project_generation=n.project_generation
                                      THEN released_bytes ELSE 0 END,
    release_file_generation=n.generation,release_project_generation=n.project_generation,
    uploads=uploads+after_held-before_held WHERE file_id=v.file_id;
  -- Reserving, restoring, approving and selecting a new head can change
  -- the charge. A reduced limit must never block revocation or cleanup.
  PERFORM content.drive_meter(n,NOT (was_private OR now_private),
    TG_OP='INSERT' OR (TG_OP='UPDATE' AND (
      (NEW.state='ready' AND (OLD.state<>'ready' OR release_delta>0)) OR
      (OLD.state='staged' AND NEW.state='removing' AND NEW.replacing IS NOT NULL AND NEW.next_index=OLD.next_index))));
  RETURN NULL;
END $$;
CREATE TRIGGER drive_measure AFTER INSERT OR UPDATE OF state,next_index,contributor_id,release_count OR DELETE
 ON content.drive_version FOR EACH ROW EXECUTE FUNCTION content.drive_measure();

-- The issuer may revoke an obsolete release. It cannot affect a replacement
-- generation, even after the same project has been transferred back.
CREATE FUNCTION content.drive_release_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  root uuid;
  activating boolean:=TG_OP='UPDATE' AND NEW.state='active';
BEGIN
  IF (OLD.state='active')=activating THEN RETURN NULL; END IF;
  SELECT resource_id INTO root FROM content.drive_version WHERE id=OLD.version_id AND file_id=OLD.node_id
    AND delivery_generation=OLD.version_generation AND state='ready' AND
      (activating OR (release_count>0 AND release_file_generation=OLD.generation
        AND release_project_generation=OLD.project_generation)) FOR UPDATE;
  IF FOUND AND root<>OLD.node_id THEN
    PERFORM 1 FROM content.drive_node WHERE id=root AND kind='project' AND workspace=OLD.owner_id
      AND generation=OLD.project_generation FOR SHARE;
  END IF;
  IF FOUND THEN
    PERFORM 1 FROM content.drive_node WHERE id=OLD.node_id AND trashed_at IS NULL AND generation=OLD.generation
      AND workspace=CASE WHEN root=OLD.node_id THEN OLD.owner_id ELSE root END FOR UPDATE;
  END IF;
  IF NOT FOUND THEN
    IF activating THEN RAISE EXCEPTION 'Stale release' USING ERRCODE='RZ404'; END IF;
    RETURN NULL;
  END IF;
  UPDATE content.drive_version SET release_count=
      CASE WHEN release_file_generation=OLD.generation AND release_project_generation=OLD.project_generation
        THEN release_count ELSE 0 END + CASE WHEN activating THEN 1 ELSE -1 END,
    release_file_generation=OLD.generation,release_project_generation=OLD.project_generation
    WHERE id=OLD.version_id;
  RETURN NULL;
END $$;
CREATE TRIGGER drive_release_change AFTER UPDATE OF state OR DELETE ON content.drive_link
  FOR EACH ROW WHEN (OLD.kind='release') EXECUTE FUNCTION content.drive_release_change();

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
        SELECT * INTO STRICT n FROM content.drive_owned WHERE id=target;
        PERFORM content.drive_meter(n,false,p_op='restore');
      ELSIF n.kind='project' THEN
        -- Cancelled transfers can still carry physical scratch under an otherwise empty project.
        PERFORM content.set_file_resource(n.route,n.category,n.id,'account',p_owner,true,n.generation+1);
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
      release_count=0,release_file_generation=0,release_project_generation=0,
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
       OR NOT EXISTS(SELECT FROM content.drive_version WHERE id=l.version_id AND sha256=p_data->>'sha256' AND state='ready' FOR UPDATE)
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
      PERFORM content.set_file_resource(n.route,n.category,n.id,'account',p_actor,true,n.generation+1);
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
        'usedBytes',r.used_bytes,'physicalBytes',r.physical_bytes,'reservedBytes',r.reserved_bytes,
        'chargedBytes',r.charged_bytes,'distributionBytes',r.distribution_bytes,'archiveBytes',r.archive_bytes,
        'ruleRevision',r.rule_revision::text,'purpose',r.purpose,'files',r.files,'reservedFiles',r.reserved_files),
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
  DELETE FROM content.file_charge_policy WHERE scope='resource' AND scope_id=p_id
    AND category IN ('game','model','package','drive');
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
  DELETE FROM content.file_charge_policy WHERE scope='account' AND scope_id=p_account;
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
DROP TRIGGER drive_release_change ON content.drive_link;
DROP FUNCTION content.drive_release_change;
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
DROP FUNCTION content.reprice_file_resource;
DROP FUNCTION content.settle_file_resource;
DROP FUNCTION content.set_file_policy;
DROP FUNCTION content.adjust_file_usage;
DROP FUNCTION content.adjust_subject_balance;
DROP FUNCTION content.file_quote;
DROP FUNCTION content.set_charge_rule;
DROP FUNCTION content.read_charge_rule;
DROP FUNCTION content.file_rule_json;
DROP FUNCTION content.lock_charge_policy;
DROP FUNCTION content.file_effective_rule;
DROP FUNCTION content.set_subject_limits;
DROP FUNCTION content.file_subject_limits;
DROP FUNCTION content.file_subject_supported;
DROP FUNCTION content.record_file_traffic;
DROP FUNCTION content.file_policy;
DROP VIEW content.drive_owned;
ALTER TABLE content.media DROP COLUMN wiki_active, DROP COLUMN wiki_subject_type, DROP COLUMN wiki_purpose,
  DROP COLUMN wiki_credit_erased, DROP COLUMN wiki_adopted, DROP COLUMN storage_purged;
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
DROP TABLE content.file_subject_balance;
DROP TABLE content.file_subject_policy;
DROP TABLE content.file_public_cost;
DROP TABLE content.file_charge_policy;
DROP TABLE content.file_charge_rule;
DROP TABLE content.music_chunk, content.music_submission;
DROP TRIGGER post_retire_videos ON content.post;
DROP FUNCTION content.retire_post_videos();
DROP TABLE content.post_video;
DROP TABLE content.video_job, content.video_decision, content.video_publication,
  content.video_directory, content.video_work_decision, content.video_work_policy, content.video_timeline, content.video_playlist,
  content.video_part, content.video_submission;
