-- migrate:up
LOCK TABLE access.resource_role_grant IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE access.current_resource_role_subject_install (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  epoch uuid NOT NULL DEFAULT gen_random_uuid(),
  cut bigint NOT NULL,
  after_key bigint NOT NULL DEFAULT 0,
  initialized_at timestamptz NOT NULL,
  complete boolean NOT NULL DEFAULT false
);
INSERT INTO access.current_resource_role_subject_install(cut,initialized_at)
SELECT COALESCE(max(erasure_key),0),clock_timestamp() FROM access.resource_role_grant;

-- The technical fence retains a routing bucket, never a subject identity after erasure.
CREATE TABLE access.current_resource_role_subject_frontier (
  subject_route integer PRIMARY KEY,
  version bigint NOT NULL,
  processed_at timestamptz NOT NULL
);
CREATE INDEX current_resource_role_key_subject ON access.current_resource_role_key
  (subject_kind,subject_id,subject_role,grant_role,route,resource_id,interval_key);

-- The live queue stays the only scheduled-work store. Old rows are tagged by bounded installation.
ALTER TABLE access.current_resource_role_due
  ADD COLUMN subject_kind text, ADD COLUMN subject_id uuid, ADD COLUMN subject_role text, ADD COLUMN grant_role text;
CREATE INDEX current_resource_role_due_subject ON access.current_resource_role_due
  (subject_kind,subject_id,subject_role,grant_role,due_at,interval_key);

CREATE FUNCTION access.touch_current_resource_role_subject(p_subject uuid, p_at timestamptz) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO access.current_resource_role_subject_frontier(subject_route,version,processed_at)
  SELECT get_byte(uuid_send(p_subject),10)*256+get_byte(uuid_send(p_subject),11),
    1,greatest(i.initialized_at,p_at)
  FROM access.current_resource_role_subject_install i WHERE i.singleton
  ON CONFLICT (subject_route) DO UPDATE SET
    version=current_resource_role_subject_frontier.version+1,
    processed_at=greatest(current_resource_role_subject_frontier.processed_at,EXCLUDED.processed_at);
$$;

CREATE OR REPLACE FUNCTION access.index_current_resource_role(source access.resource_role_grant) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE anchor timestamptz;
BEGIN
  INSERT INTO access.current_resource_role_frontier(route,resource_id,processed_at)
  SELECT source.route,source.resource_id,initialized_at FROM access.current_resource_role_install WHERE singleton
  ON CONFLICT DO NOTHING;
  UPDATE access.current_resource_role_frontier SET version=version+1
  WHERE route=source.route AND resource_id=source.resource_id RETURNING processed_at INTO STRICT anchor;
  PERFORM access.touch_current_resource_role_subject(source.subject_id,anchor);
  DELETE FROM access.current_resource_role_key WHERE interval_key=source.erasure_key;
  DELETE FROM access.current_resource_role_due WHERE interval_key=source.erasure_key;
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

CREATE OR REPLACE FUNCTION access.capture_current_resource_role() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE anchor timestamptz;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    -- Even deletion of the final source row advances the native resource version.
    INSERT INTO access.current_resource_role_frontier(route,resource_id,processed_at)
    SELECT OLD.route,OLD.resource_id,initialized_at FROM access.current_resource_role_install WHERE singleton
    ON CONFLICT DO NOTHING;
    UPDATE access.current_resource_role_frontier SET version=version+1
    WHERE route=OLD.route AND resource_id=OLD.resource_id RETURNING processed_at INTO STRICT anchor;
    IF TG_OP = 'DELETE' OR OLD.subject_id IS DISTINCT FROM NEW.subject_id THEN
      PERFORM access.touch_current_resource_role_subject(OLD.subject_id,anchor);
    END IF;
    DELETE FROM access.current_resource_role_key WHERE interval_key=OLD.erasure_key;
    DELETE FROM access.current_resource_role_due WHERE interval_key=OLD.erasure_key;
  END IF;
  IF TG_OP <> 'DELETE' THEN PERFORM access.index_current_resource_role(NEW); END IF;
  RETURN NULL;
END; $$;

CREATE FUNCTION access.reset_current_resource_role_subjects() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE access.current_resource_role_subject_install
    SET epoch=gen_random_uuid(),cut=0,after_key=0,initialized_at=clock_timestamp(),complete=true
    WHERE singleton;
  DELETE FROM access.current_resource_role_subject_frontier;
  RETURN NULL;
END; $$;
CREATE TRIGGER current_resource_role_subject_reset AFTER TRUNCATE ON access.resource_role_grant
FOR EACH STATEMENT EXECUTE FUNCTION access.reset_current_resource_role_subjects();

-- A tick consumes at most 100 rows/boundaries in total. During adoption reserve part of a
-- ready forward worker's budget for inverse coverage so fresh due work cannot starve it.
CREATE OR REPLACE FUNCTION access.advance_current_resource_roles(p_at timestamptz DEFAULT clock_timestamp()) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE install access.current_resource_role_install; subjects access.current_resource_role_subject_install;
  source access.resource_role_grant; item access.current_resource_role_due;
  anchor timestamptz; touched integer := 0;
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
        WHERE interval_key=source.erasure_key AND subject_id IS NULL;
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
    SELECT * INTO source FROM access.resource_role_grant WHERE erasure_key=item.interval_key FOR SHARE;
    IF NOT FOUND THEN CONTINUE; END IF;
    SELECT processed_at INTO STRICT anchor FROM access.current_resource_role_frontier
      WHERE route=item.route AND resource_id=item.resource_id FOR UPDATE;
    DELETE FROM access.current_resource_role_due WHERE route=item.route AND resource_id=item.resource_id
      AND due_at=item.due_at AND interval_key=item.interval_key;
    IF NOT FOUND THEN CONTINUE; END IF;
    anchor := greatest(anchor,item.due_at);
    PERFORM access.touch_current_resource_role_subject(source.subject_id,anchor);
    DELETE FROM access.current_resource_role_key WHERE interval_key=item.interval_key;
    IF source.valid @> anchor THEN
      INSERT INTO access.current_resource_role_key VALUES
        (source.route,source.resource_id,source.grant_role,source.subject_kind,source.subject_id,source.subject_role,source.erasure_key)
        ON CONFLICT DO NOTHING;
    END IF;
    UPDATE access.current_resource_role_frontier SET processed_at=anchor,version=version+1
      WHERE route=item.route AND resource_id=item.resource_id;
    touched := touched+1;
  END LOOP;
  RETURN touched;
END; $$;

-- migrate:down
DROP TRIGGER current_resource_role_subject_reset ON access.resource_role_grant;
DROP FUNCTION access.reset_current_resource_role_subjects();

CREATE OR REPLACE FUNCTION access.index_current_resource_role(source access.resource_role_grant) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE anchor timestamptz;
BEGIN
  INSERT INTO access.current_resource_role_frontier(route,resource_id,processed_at)
  SELECT source.route,source.resource_id,initialized_at FROM access.current_resource_role_install WHERE singleton
  ON CONFLICT DO NOTHING;
  UPDATE access.current_resource_role_frontier SET version=version+1
  WHERE route=source.route AND resource_id=source.resource_id RETURNING processed_at INTO STRICT anchor;
  DELETE FROM access.current_resource_role_key WHERE interval_key=source.erasure_key;
  DELETE FROM access.current_resource_role_due WHERE interval_key=source.erasure_key;
  IF source.valid @> anchor THEN
    INSERT INTO access.current_resource_role_key VALUES
      (source.route,source.resource_id,source.grant_role,source.subject_kind,source.subject_id,source.subject_role,source.erasure_key);
  END IF;
  INSERT INTO access.current_resource_role_due
    SELECT source.route,source.resource_id,boundary,source.erasure_key
    FROM (VALUES (lower(source.valid)),(upper(source.valid))) b(boundary)
    WHERE boundary > anchor ON CONFLICT DO NOTHING;
END; $$;
CREATE OR REPLACE FUNCTION access.capture_current_resource_role() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    -- Even deletion of the final source row advances the native resource version.
    INSERT INTO access.current_resource_role_frontier(route,resource_id,processed_at)
    SELECT OLD.route,OLD.resource_id,initialized_at FROM access.current_resource_role_install WHERE singleton
    ON CONFLICT DO NOTHING;
    UPDATE access.current_resource_role_frontier SET version=version+1
    WHERE route=OLD.route AND resource_id=OLD.resource_id;
    DELETE FROM access.current_resource_role_key WHERE interval_key=OLD.erasure_key;
    DELETE FROM access.current_resource_role_due WHERE interval_key=OLD.erasure_key;
  END IF;
  IF TG_OP <> 'DELETE' THEN PERFORM access.index_current_resource_role(NEW); END IF;
  RETURN NULL;
END; $$;

-- One bounded default-upkeep transaction: <=100 installation rows OR <=100 due boundaries.
-- Only installation discovers history, using the immutable erasure-key high water captured above.
-- Default work uses database time; an explicit trusted time supports deterministic boundary fixtures.
CREATE OR REPLACE FUNCTION access.advance_current_resource_roles(p_at timestamptz DEFAULT clock_timestamp()) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE install access.current_resource_role_install; source access.resource_role_grant;
  item access.current_resource_role_due; anchor timestamptz; touched integer := 0;
BEGIN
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
  -- Each iteration removes one exact due reference. The index supplies its next start key.
  FOR counter IN 1..100 LOOP
    SELECT * INTO item FROM access.current_resource_role_due WHERE due_at <= p_at
      ORDER BY due_at,route,resource_id,interval_key LIMIT 1;
    EXIT WHEN NOT FOUND;
    SELECT processed_at INTO STRICT anchor FROM access.current_resource_role_frontier
      WHERE route=item.route AND resource_id=item.resource_id FOR UPDATE;
    -- A concurrent source writer may have removed/replaced this boundary before the frontier lock.
    DELETE FROM access.current_resource_role_due WHERE route=item.route AND resource_id=item.resource_id
      AND due_at=item.due_at AND interval_key=item.interval_key;
    IF NOT FOUND THEN CONTINUE; END IF;
    anchor := greatest(anchor,item.due_at);
    DELETE FROM access.current_resource_role_key WHERE interval_key=item.interval_key;
    INSERT INTO access.current_resource_role_key
      SELECT route,resource_id,grant_role,subject_kind,subject_id,subject_role,erasure_key
      FROM access.resource_role_grant WHERE erasure_key=item.interval_key AND valid @> anchor
      ON CONFLICT DO NOTHING;
    UPDATE access.current_resource_role_frontier SET processed_at=anchor,version=version+1
      WHERE route=item.route AND resource_id=item.resource_id;
    touched := touched+1;
  END LOOP;
  RETURN touched;
END; $$;

DROP FUNCTION access.touch_current_resource_role_subject(uuid,timestamptz);
DROP INDEX access.current_resource_role_key_subject;
DROP INDEX access.current_resource_role_due_subject;
ALTER TABLE access.current_resource_role_due DROP COLUMN subject_kind, DROP COLUMN subject_id,
  DROP COLUMN subject_role, DROP COLUMN grant_role;
DROP TABLE access.current_resource_role_subject_frontier,access.current_resource_role_subject_install;
