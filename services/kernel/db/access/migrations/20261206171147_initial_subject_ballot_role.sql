-- migrate:up

ALTER TABLE access.resource_initialization
  ADD COLUMN ballot_role_at timestamp with time zone,
  ADD COLUMN ballot_role_key bigint,
  ADD COLUMN ballot_role_transaction uuid,
  ADD COLUMN ballot_role_revoked boolean DEFAULT false NOT NULL,
  ADD CONSTRAINT initial_subject_ballot_role_shape CHECK (
      (ballot_role_key IS NULL AND ballot_role_at IS NULL AND ballot_role_transaction IS NULL AND NOT ballot_role_revoked)
      OR (resource_type = 'semantic.subject' AND ballot_role_key IS NOT NULL AND ballot_role_key > 0
        AND ballot_role_at IS NOT NULL AND ballot_role_transaction IS NOT NULL));

CREATE UNIQUE INDEX initial_subject_ballot_role_key ON access.resource_initialization (ballot_role_key)
  WHERE ballot_role_key IS NOT NULL;

CREATE VIEW access.resource_role_intervals AS
 SELECT route,resource_id,subject_kind,subject_id,subject_role,grant_role,valid,transaction_id,erasure_key,
   false AS initial_ballot
 FROM access.resource_role_grant
 UNION ALL
 SELECT route,resource_id,'active_accounts'::text,'00000000-0000-0000-0000-000000000000'::uuid,''::text,
   'semantic.subject.classification_ballot_standing'::text,tstzrange(ballot_role_at,NULL,'[)'),
   ballot_role_transaction,ballot_role_key,true
 FROM access.resource_initialization
 WHERE ballot_role_key IS NOT NULL AND NOT ballot_role_revoked;

ALTER TABLE access.current_resource_role_key
  DROP CONSTRAINT current_resource_role_key_interval_key_fkey,
  ADD COLUMN initial_ballot boolean DEFAULT false NOT NULL,
  ADD COLUMN explicit_interval_key bigint GENERATED ALWAYS AS (CASE WHEN NOT initial_ballot THEN interval_key END) STORED,
  ADD CONSTRAINT current_resource_role_key_interval_key_fkey FOREIGN KEY (route,explicit_interval_key)
    REFERENCES access.resource_role_grant(route,erasure_key) ON DELETE CASCADE;

ALTER TABLE access.current_resource_role_due
  DROP CONSTRAINT current_resource_role_due_interval_key_fkey,
  ADD COLUMN initial_ballot boolean DEFAULT false NOT NULL,
  ADD COLUMN explicit_interval_key bigint GENERATED ALWAYS AS (CASE WHEN NOT initial_ballot THEN interval_key END) STORED,
  ADD CONSTRAINT current_resource_role_due_interval_key_fkey FOREIGN KEY (route,explicit_interval_key)
    REFERENCES access.resource_role_grant(route,erasure_key) ON DELETE CASCADE;

CREATE FUNCTION access.index_current_resource_role(source access.resource_role_grant, replace_existing boolean, defer_future_insert boolean, initial_ballot boolean) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE anchor timestamptz;
BEGIN
  INSERT INTO access.current_resource_role_frontier(route,resource_id,processed_at)
  SELECT source.route,source.resource_id,initialized_at FROM access.current_resource_role_install WHERE singleton
  ON CONFLICT DO NOTHING;
  UPDATE access.current_resource_role_frontier SET version=version+1
  WHERE route=source.route AND resource_id=source.resource_id RETURNING processed_at INTO STRICT anchor;
  -- A new future interval only adds due boundaries. Inverse readers include
  -- the earliest due boundary in their witness. The due worker advances the
  -- subject frontier when it makes the interval current.
  IF (defer_future_insert AND isfinite(lower(source.valid)) AND lower(source.valid)>anchor) IS NOT TRUE THEN
    PERFORM access.touch_current_resource_role_subject(source.subject_id,anchor);
  END IF;
  IF replace_existing THEN
    DELETE FROM access.current_resource_role_key WHERE route=source.route AND interval_key=source.erasure_key;
    DELETE FROM access.current_resource_role_due WHERE route=source.route AND interval_key=source.erasure_key;
  END IF;
  IF source.valid @> anchor THEN
    INSERT INTO access.current_resource_role_key(route,resource_id,grant_role,subject_kind,subject_id,subject_role,interval_key,initial_ballot) VALUES
      (source.route,source.resource_id,source.grant_role,source.subject_kind,source.subject_id,source.subject_role,source.erasure_key,initial_ballot);
  END IF;
  INSERT INTO access.current_resource_role_due
    (route,resource_id,due_at,interval_key,subject_kind,subject_id,subject_role,grant_role,initial_ballot)
    SELECT source.route,source.resource_id,boundary,source.erasure_key,
      source.subject_kind,source.subject_id,source.subject_role,source.grant_role,initial_ballot
    FROM (VALUES (lower(source.valid)),(upper(source.valid))) b(boundary)
    WHERE boundary > anchor ON CONFLICT DO NOTHING;
END; $$;

CREATE OR REPLACE FUNCTION access.index_current_resource_role(source access.resource_role_grant, replace_existing boolean, defer_future_insert boolean) RETURNS void
    LANGUAGE sql
    AS $$
  SELECT access.index_current_resource_role(source,replace_existing,defer_future_insert,false)
$$;

CREATE OR REPLACE FUNCTION access.advance_current_resource_roles(p_at timestamp with time zone DEFAULT clock_timestamp()) RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE install access.current_resource_role_install; subjects access.current_resource_role_subject_install;
  source access.resource_role_grant; item access.current_resource_role_due;
  anchor timestamptz; touched integer := 0; candidate record;
  subject_routes integer[] := ARRAY[]::integer[];
  subject_anchors timestamptz[] := ARRAY[]::timestamptz[];
BEGIN
  LOCK TABLE access.resource_role_grant IN ACCESS SHARE MODE;
  SELECT * INTO STRICT install FROM access.current_resource_role_install WHERE singleton FOR UPDATE;
  IF NOT install.complete THEN
    FOR candidate IN
      SELECT route,resource_id,erasure_key,initial_ballot FROM access.resource_role_intervals
      WHERE erasure_key > install.after_key AND erasure_key <= install.cut
      ORDER BY erasure_key LIMIT 100
    LOOP
      IF candidate.initial_ballot THEN
        SELECT v.route,v.resource_id,v.subject_kind,v.subject_id,v.subject_role,v.grant_role,
          v.valid,v.transaction_id,v.erasure_key INTO source
        FROM access.resource_role_intervals v JOIN access.resource_initialization i
          ON (i.route,i.resource_id)=(v.route,v.resource_id)
        WHERE v.initial_ballot AND v.erasure_key=candidate.erasure_key
          AND i.ballot_role_key=v.erasure_key AND NOT i.ballot_role_revoked FOR SHARE OF i;
      ELSE
        SELECT * INTO source FROM access.resource_role_grant
        WHERE erasure_key=candidate.erasure_key FOR UPDATE;
      END IF;
      IF FOUND THEN PERFORM access.index_current_resource_role(source,true,false,candidate.initial_ballot); END IF;
      install.after_key := candidate.erasure_key;
      touched := touched+1;
    END LOOP;
    UPDATE access.current_resource_role_install SET after_key=install.after_key,
      complete=(touched < 100 OR install.after_key=install.cut) WHERE singleton;
    RETURN touched;
  END IF;

  SELECT * INTO STRICT subjects FROM access.current_resource_role_subject_install WHERE singleton;
  IF NOT subjects.complete THEN
    FOR source IN SELECT * FROM access.resource_role_grant
      WHERE erasure_key > subjects.after_key AND erasure_key <= subjects.cut
      ORDER BY erasure_key LIMIT 25 FOR SHARE
    LOOP
      SELECT processed_at INTO STRICT anchor FROM access.current_resource_role_frontier
        WHERE route=source.route AND resource_id=source.resource_id;
      PERFORM access.touch_current_resource_role_subject(source.subject_id,anchor);
      UPDATE access.current_resource_role_due SET subject_kind=source.subject_kind,
        subject_id=source.subject_id,subject_role=source.subject_role,grant_role=source.grant_role
        WHERE route=source.route AND interval_key=source.erasure_key AND subject_id IS NULL;
      subjects.after_key := source.erasure_key;
      touched := touched+1;
    END LOOP;
    UPDATE access.current_resource_role_subject_install SET after_key=subjects.after_key,
      complete=(touched < 25 OR subjects.after_key=subjects.cut) WHERE singleton;
  END IF;

  FOR counter IN touched+1..100 LOOP
    SELECT * INTO item FROM access.current_resource_role_due WHERE due_at <= p_at
      ORDER BY due_at,route,resource_id,interval_key LIMIT 1;
    EXIT WHEN NOT FOUND;
    -- Take the same source-before-frontier order as the source writer and recheck the scheduled key.
    IF item.initial_ballot THEN
      SELECT v.route,v.resource_id,v.subject_kind,v.subject_id,v.subject_role,v.grant_role,
        v.valid,v.transaction_id,v.erasure_key INTO source
      FROM access.resource_role_intervals v JOIN access.resource_initialization i
        ON (i.route,i.resource_id)=(v.route,v.resource_id)
      WHERE v.initial_ballot AND (v.route,v.resource_id,v.erasure_key)=(item.route,item.resource_id,item.interval_key)
        AND i.ballot_role_key=v.erasure_key AND NOT i.ballot_role_revoked FOR SHARE OF i;
    ELSE
      SELECT * INTO source FROM access.resource_role_grant
      WHERE route=item.route AND erasure_key=item.interval_key FOR SHARE;
    END IF;
    IF NOT FOUND THEN CONTINUE; END IF;
    SELECT processed_at INTO STRICT anchor FROM access.current_resource_role_frontier
      WHERE route=item.route AND resource_id=item.resource_id FOR UPDATE;
    DELETE FROM access.current_resource_role_due WHERE route=item.route AND resource_id=item.resource_id
      AND due_at=item.due_at AND interval_key=item.interval_key;
    IF NOT FOUND THEN CONTINUE; END IF;
    anchor := greatest(anchor,item.due_at);
    subject_routes := array_append(subject_routes,get_byte(uuid_send(source.subject_id),10)*256+get_byte(uuid_send(source.subject_id),11));
    subject_anchors := array_append(subject_anchors,anchor);
    DELETE FROM access.current_resource_role_key WHERE route=item.route AND interval_key=item.interval_key;
    IF source.valid @> anchor THEN
      INSERT INTO access.current_resource_role_key(route,resource_id,grant_role,subject_kind,subject_id,subject_role,interval_key,initial_ballot) VALUES
        (source.route,source.resource_id,source.grant_role,source.subject_kind,source.subject_id,source.subject_role,source.erasure_key,item.initial_ballot)
        ON CONFLICT DO NOTHING;
    END IF;
    UPDATE access.current_resource_role_frontier SET processed_at=anchor,version=version+1
      WHERE route=item.route AND resource_id=item.resource_id;
    touched := touched+1;
  END LOOP;
  -- The batch is atomic. Keep each boundary's version increment and the
  -- strongest processed point, with one frontier write per subject route.
  IF cardinality(subject_routes)>0 THEN
    INSERT INTO access.current_resource_role_subject_frontier(subject_route,version,processed_at)
    SELECT due.subject_route,count(*),greatest(subjects.initialized_at,max(due.anchor))
    FROM unnest(subject_routes,subject_anchors) AS due(subject_route,anchor)
    GROUP BY due.subject_route
    ORDER BY due.subject_route
    ON CONFLICT (subject_route) DO UPDATE SET
      version=current_resource_role_subject_frontier.version+EXCLUDED.version,
      processed_at=greatest(current_resource_role_subject_frontier.processed_at,EXCLUDED.processed_at);
  END IF;
  RETURN touched;
END; $$;

CREATE FUNCTION access.lock_initial_subject_ballot_role(resource_id uuid) RETURNS void
    LANGUAGE sql
    AS $$
  SELECT pg_advisory_xact_lock(hashtextextended('semantic.subject.classification_ballot_standing/'||resource_id::text,0));
$$;

CREATE FUNCTION access.guard_initial_subject_ballot_role() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM access.lock_initial_subject_ballot_role(NEW.resource_id);
  IF EXISTS (
    SELECT FROM access.resource_role_grant g
    WHERE (g.route,g.resource_id,g.subject_kind,g.subject_id,g.subject_role,g.grant_role)=
      (NEW.route,NEW.resource_id,'active_accounts','00000000-0000-0000-0000-000000000000'::uuid,'',
       'semantic.subject.classification_ballot_standing')
      AND g.valid && tstzrange(NEW.ballot_role_at,NULL,'[)')
  ) THEN RAISE EXCEPTION 'overlapping initial subject ballot role interval' USING ERRCODE='23P01'; END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION access.guard_explicit_subject_ballot_role() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE birth_at timestamptz; revoked boolean;
BEGIN
  -- The initializer and explicit insertion share a native lock even before the resource row exists.
  PERFORM access.lock_initial_subject_ballot_role(NEW.resource_id);
  SELECT ballot_role_at,ballot_role_revoked INTO birth_at,revoked
  FROM access.resource_initialization
  WHERE route=NEW.route AND resource_id=NEW.resource_id FOR UPDATE;
  IF birth_at IS NOT NULL AND NOT revoked AND NEW.valid && tstzrange(birth_at,NULL,'[)') THEN
    RAISE EXCEPTION 'overlapping initial subject ballot role interval' USING ERRCODE='23P01';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION access.capture_initial_subject_ballot_role() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE anchor timestamptz;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.ballot_role_key IS NULL THEN RETURN NULL; END IF;
    PERFORM access.index_current_resource_role(
      ROW(NEW.route,NEW.resource_id,'active_accounts','00000000-0000-0000-0000-000000000000'::uuid,'',
          'semantic.subject.classification_ballot_standing',tstzrange(NEW.ballot_role_at,NULL,'[)'),
          NEW.ballot_role_transaction,NEW.ballot_role_key)::access.resource_role_grant,
      false,true,true);
    PERFORM core.bump_publication_authority(NEW.route/16);
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND ((NEW.route,NEW.resource_id,NEW.ballot_role_at,NEW.ballot_role_key,NEW.ballot_role_transaction)
     IS DISTINCT FROM (OLD.route,OLD.resource_id,OLD.ballot_role_at,OLD.ballot_role_key,OLD.ballot_role_transaction)
     OR (OLD.ballot_role_revoked AND NOT NEW.ballot_role_revoked)) THEN
    RAISE EXCEPTION 'initial subject ballot role origin is immutable' USING ERRCODE='23514';
  END IF;
  IF OLD.ballot_role_key IS NULL OR OLD.ballot_role_revoked
     OR (TG_OP='UPDATE' AND NOT NEW.ballot_role_revoked) THEN RETURN NULL; END IF;
  UPDATE access.current_resource_role_frontier SET version=version+1
  WHERE route=OLD.route AND resource_id=OLD.resource_id RETURNING processed_at INTO STRICT anchor;
  PERFORM access.touch_current_resource_role_subject('00000000-0000-0000-0000-000000000000'::uuid,anchor);
  DELETE FROM access.current_resource_role_key WHERE route=OLD.route AND interval_key=OLD.ballot_role_key;
  DELETE FROM access.current_resource_role_due WHERE route=OLD.route AND interval_key=OLD.ballot_role_key;
  PERFORM core.bump_publication_authority(OLD.route/16);
  RETURN NULL;
END;
$$;

DROP TRIGGER resource_initialization_publication_authority ON access.resource_initialization;

CREATE TRIGGER resource_initialization_publication_authority AFTER INSERT OR DELETE OR UPDATE OF route, resource_id, resource_type, creator_id, initialized_at ON access.resource_initialization FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER initial_subject_ballot_role_guard BEFORE INSERT ON access.resource_initialization
FOR EACH ROW WHEN (NEW.ballot_role_key IS NOT NULL) EXECUTE FUNCTION access.guard_initial_subject_ballot_role();

CREATE TRIGGER initial_subject_ballot_role_capture
AFTER INSERT OR DELETE OR UPDATE OF route,resource_id,ballot_role_at,ballot_role_key,ballot_role_transaction,ballot_role_revoked
ON access.resource_initialization FOR EACH ROW EXECUTE FUNCTION access.capture_initial_subject_ballot_role();

CREATE TRIGGER explicit_subject_ballot_role_guard BEFORE INSERT OR UPDATE ON access.resource_role_grant
FOR EACH ROW WHEN (NEW.subject_kind='active_accounts' AND NEW.grant_role='semantic.subject.classification_ballot_standing')
EXECUTE FUNCTION access.guard_explicit_subject_ballot_role();

CREATE OR REPLACE FUNCTION access.reset_current_resource_role_subjects() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE ballot_cut bigint; at timestamptz:=clock_timestamp();
BEGIN
  SELECT coalesce(max(ballot_role_key),0) INTO ballot_cut
  FROM access.resource_initialization WHERE NOT ballot_role_revoked;
  IF ballot_cut>0 THEN
    UPDATE access.current_resource_role_install
    SET cut=ballot_cut,after_key=0,initialized_at=at,complete=false WHERE singleton;
  END IF;
  UPDATE access.current_resource_role_subject_install
    SET epoch=gen_random_uuid(),cut=0,after_key=0,initialized_at=at,complete=true
    WHERE singleton;
  DELETE FROM access.current_resource_role_subject_frontier;
  RETURN NULL;
END; $$;

-- migrate:down

DROP TRIGGER explicit_subject_ballot_role_guard ON access.resource_role_grant;

DROP TRIGGER initial_subject_ballot_role_capture ON access.resource_initialization;

DROP TRIGGER initial_subject_ballot_role_guard ON access.resource_initialization;

DROP TRIGGER resource_initialization_publication_authority ON access.resource_initialization;

-- Restore the source with the same interval identity and keep its existing current/due references.
ALTER TABLE access.resource_role_grant DISABLE TRIGGER current_resource_role_writer;
ALTER TABLE access.resource_role_grant DISABLE TRIGGER resource_role_publication_authority;
INSERT INTO access.resource_role_grant
  (route,resource_id,subject_kind,subject_id,subject_role,grant_role,valid,transaction_id,erasure_key)
OVERRIDING SYSTEM VALUE
SELECT route,resource_id,subject_kind,subject_id,subject_role,grant_role,valid,transaction_id,erasure_key
FROM access.resource_role_intervals WHERE initial_ballot;
UPDATE access.current_resource_role_key SET initial_ballot=false WHERE initial_ballot;
UPDATE access.current_resource_role_due SET initial_ballot=false WHERE initial_ballot;
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE access.resource_role_grant ENABLE TRIGGER resource_role_publication_authority;
ALTER TABLE access.resource_role_grant ENABLE TRIGGER current_resource_role_writer;

CREATE TRIGGER resource_initialization_publication_authority AFTER INSERT OR DELETE OR UPDATE ON access.resource_initialization FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

DROP FUNCTION access.guard_explicit_subject_ballot_role();

DROP FUNCTION access.guard_initial_subject_ballot_role();

DROP FUNCTION access.lock_initial_subject_ballot_role(uuid);

DROP FUNCTION access.capture_initial_subject_ballot_role();

CREATE OR REPLACE FUNCTION access.advance_current_resource_roles(p_at timestamp with time zone DEFAULT clock_timestamp()) RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE install access.current_resource_role_install; subjects access.current_resource_role_subject_install;
  source access.resource_role_grant; item access.current_resource_role_due;
  anchor timestamptz; touched integer := 0;
  subject_routes integer[] := ARRAY[]::integer[];
  subject_anchors timestamptz[] := ARRAY[]::timestamptz[];
BEGIN
  LOCK TABLE access.resource_role_grant IN ACCESS SHARE MODE;
  SELECT * INTO STRICT install FROM access.current_resource_role_install WHERE singleton FOR UPDATE;
  IF NOT install.complete THEN
    FOR source IN SELECT * FROM access.resource_role_grant
      WHERE erasure_key > install.after_key AND erasure_key <= install.cut
      ORDER BY erasure_key LIMIT 100 FOR UPDATE
    LOOP
      PERFORM access.index_current_resource_role(source);
      install.after_key := source.erasure_key;
      touched := touched+1;
    END LOOP;
    UPDATE access.current_resource_role_install SET after_key=install.after_key,
      complete=(touched < 100 OR install.after_key=install.cut) WHERE singleton;
    RETURN touched;
  END IF;

  SELECT * INTO STRICT subjects FROM access.current_resource_role_subject_install WHERE singleton;
  IF NOT subjects.complete THEN
    FOR source IN SELECT * FROM access.resource_role_grant
      WHERE erasure_key > subjects.after_key AND erasure_key <= subjects.cut
      ORDER BY erasure_key LIMIT 25 FOR SHARE
    LOOP
      SELECT processed_at INTO STRICT anchor FROM access.current_resource_role_frontier
        WHERE route=source.route AND resource_id=source.resource_id;
      PERFORM access.touch_current_resource_role_subject(source.subject_id,anchor);
      UPDATE access.current_resource_role_due SET subject_kind=source.subject_kind,
        subject_id=source.subject_id,subject_role=source.subject_role,grant_role=source.grant_role
        WHERE route=source.route AND interval_key=source.erasure_key AND subject_id IS NULL;
      subjects.after_key := source.erasure_key;
      touched := touched+1;
    END LOOP;
    UPDATE access.current_resource_role_subject_install SET after_key=subjects.after_key,
      complete=(touched < 25 OR subjects.after_key=subjects.cut) WHERE singleton;
  END IF;

  FOR counter IN touched+1..100 LOOP
    SELECT * INTO item FROM access.current_resource_role_due WHERE due_at <= p_at
      ORDER BY due_at,route,resource_id,interval_key LIMIT 1;
    EXIT WHEN NOT FOUND;
    -- Take the same source-before-frontier order as the source writer and recheck the scheduled key.
    SELECT * INTO source FROM access.resource_role_grant WHERE route=item.route AND erasure_key=item.interval_key FOR SHARE;
    IF NOT FOUND THEN CONTINUE; END IF;
    SELECT processed_at INTO STRICT anchor FROM access.current_resource_role_frontier
      WHERE route=item.route AND resource_id=item.resource_id FOR UPDATE;
    DELETE FROM access.current_resource_role_due WHERE route=item.route AND resource_id=item.resource_id
      AND due_at=item.due_at AND interval_key=item.interval_key;
    IF NOT FOUND THEN CONTINUE; END IF;
    anchor := greatest(anchor,item.due_at);
    subject_routes := array_append(subject_routes,get_byte(uuid_send(source.subject_id),10)*256+get_byte(uuid_send(source.subject_id),11));
    subject_anchors := array_append(subject_anchors,anchor);
    DELETE FROM access.current_resource_role_key WHERE route=item.route AND interval_key=item.interval_key;
    IF source.valid @> anchor THEN
      INSERT INTO access.current_resource_role_key VALUES
        (source.route,source.resource_id,source.grant_role,source.subject_kind,source.subject_id,source.subject_role,source.erasure_key)
        ON CONFLICT DO NOTHING;
    END IF;
    UPDATE access.current_resource_role_frontier SET processed_at=anchor,version=version+1
      WHERE route=item.route AND resource_id=item.resource_id;
    touched := touched+1;
  END LOOP;
  -- The batch is atomic. Keep each boundary's version increment and the
  -- strongest processed point, with one frontier write per subject route.
  IF cardinality(subject_routes)>0 THEN
    INSERT INTO access.current_resource_role_subject_frontier(subject_route,version,processed_at)
    SELECT due.subject_route,count(*),greatest(subjects.initialized_at,max(due.anchor))
    FROM unnest(subject_routes,subject_anchors) AS due(subject_route,anchor)
    GROUP BY due.subject_route
    ORDER BY due.subject_route
    ON CONFLICT (subject_route) DO UPDATE SET
      version=current_resource_role_subject_frontier.version+EXCLUDED.version,
      processed_at=greatest(current_resource_role_subject_frontier.processed_at,EXCLUDED.processed_at);
  END IF;
  RETURN touched;
END; $$;

CREATE OR REPLACE FUNCTION access.index_current_resource_role(source access.resource_role_grant, replace_existing boolean, defer_future_insert boolean) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE anchor timestamptz;
BEGIN
  INSERT INTO access.current_resource_role_frontier(route,resource_id,processed_at)
  SELECT source.route,source.resource_id,initialized_at FROM access.current_resource_role_install WHERE singleton
  ON CONFLICT DO NOTHING;
  UPDATE access.current_resource_role_frontier SET version=version+1
  WHERE route=source.route AND resource_id=source.resource_id RETURNING processed_at INTO STRICT anchor;
  -- A new future interval only adds due boundaries. Inverse readers include
  -- the earliest due boundary in their witness. The due worker advances the
  -- subject frontier when it makes the interval current.
  IF (defer_future_insert AND isfinite(lower(source.valid)) AND lower(source.valid)>anchor) IS NOT TRUE THEN
    PERFORM access.touch_current_resource_role_subject(source.subject_id,anchor);
  END IF;
  IF replace_existing THEN
    DELETE FROM access.current_resource_role_key WHERE route=source.route AND interval_key=source.erasure_key;
    DELETE FROM access.current_resource_role_due WHERE route=source.route AND interval_key=source.erasure_key;
  END IF;
  IF source.valid @> anchor THEN
    INSERT INTO access.current_resource_role_key VALUES
      (source.route,source.resource_id,source.grant_role,source.subject_kind,source.subject_id,source.subject_role,source.erasure_key);
  END IF;
  INSERT INTO access.current_resource_role_due
    (route,resource_id,due_at,interval_key,subject_kind,subject_id,subject_role,grant_role)
    SELECT source.route,source.resource_id,boundary,source.erasure_key,
      source.subject_kind,source.subject_id,source.subject_role,source.grant_role
    FROM (VALUES (lower(source.valid)),(upper(source.valid))) b(boundary)
    WHERE boundary > anchor ON CONFLICT DO NOTHING;
END; $$;

DROP FUNCTION access.index_current_resource_role(access.resource_role_grant,boolean,boolean,boolean);

ALTER TABLE access.current_resource_role_key
  DROP CONSTRAINT current_resource_role_key_interval_key_fkey,
  DROP COLUMN explicit_interval_key,
  DROP COLUMN initial_ballot,
  ADD CONSTRAINT current_resource_role_key_interval_key_fkey FOREIGN KEY (route,interval_key)
    REFERENCES access.resource_role_grant(route,erasure_key) ON DELETE CASCADE;

ALTER TABLE access.current_resource_role_due
  DROP CONSTRAINT current_resource_role_due_interval_key_fkey,
  DROP COLUMN explicit_interval_key,
  DROP COLUMN initial_ballot,
  ADD CONSTRAINT current_resource_role_due_interval_key_fkey FOREIGN KEY (route,interval_key)
    REFERENCES access.resource_role_grant(route,erasure_key) ON DELETE CASCADE;

DROP VIEW access.resource_role_intervals;

DROP INDEX access.initial_subject_ballot_role_key;

ALTER TABLE access.resource_initialization
  DROP CONSTRAINT initial_subject_ballot_role_shape,
  DROP COLUMN ballot_role_revoked,
  DROP COLUMN ballot_role_transaction,
  DROP COLUMN ballot_role_key,
  DROP COLUMN ballot_role_at;

CREATE OR REPLACE FUNCTION access.reset_current_resource_role_subjects() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE access.current_resource_role_subject_install
    SET epoch=gen_random_uuid(),cut=0,after_key=0,initialized_at=clock_timestamp(),complete=true
    WHERE singleton;
  DELETE FROM access.current_resource_role_subject_frontier;
  RETURN NULL;
END; $$;
