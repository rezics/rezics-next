-- migrate:up
-- The routed role migrations replaced the maintenance entry and capture functions
-- installed by the inverse directory. Rebind both projections to the same writes.
LOCK TABLE access.resource_role_grant IN SHARE ROW EXCLUSIVE MODE;

CREATE OR REPLACE FUNCTION access.index_current_resource_role(source access.resource_role_grant, replace_existing boolean) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE anchor timestamptz;
BEGIN
  INSERT INTO access.current_resource_role_frontier(route,resource_id,processed_at)
  SELECT source.route,source.resource_id,initialized_at FROM access.current_resource_role_install WHERE singleton
  ON CONFLICT DO NOTHING;
  UPDATE access.current_resource_role_frontier SET version=version+1
  WHERE route=source.route AND resource_id=source.resource_id RETURNING processed_at INTO STRICT anchor;
  PERFORM access.touch_current_resource_role_subject(source.subject_id,anchor);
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

CREATE OR REPLACE FUNCTION access.capture_current_resource_role() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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
    DELETE FROM access.current_resource_role_key WHERE route=OLD.route AND interval_key=OLD.erasure_key;
    DELETE FROM access.current_resource_role_due WHERE route=OLD.route AND interval_key=OLD.erasure_key;
  END IF;
  -- A new interval key has no dependent rows. An update already removed its old keys above.
  IF TG_OP <> 'DELETE' THEN PERFORM access.index_current_resource_role(NEW, false); END IF;
  RETURN NULL;
END; $$;

CREATE OR REPLACE FUNCTION access.advance_current_resource_roles(p_at timestamp with time zone DEFAULT clock_timestamp()) RETURNS integer
    LANGUAGE plpgsql
    AS $$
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
    PERFORM access.touch_current_resource_role_subject(source.subject_id,anchor);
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
  RETURN touched;
END; $$;

-- Include intervals written while the routed capture omitted subject provenance.
WITH watermark AS (
  SELECT COALESCE(max(erasure_key),0) AS cut FROM access.resource_role_grant
)
UPDATE access.current_resource_role_subject_install i
SET epoch=gen_random_uuid(),cut=watermark.cut,after_key=0,
  initialized_at=clock_timestamp(),complete=(watermark.cut=0)
FROM watermark WHERE i.singleton;

-- migrate:down
CREATE OR REPLACE FUNCTION access.advance_current_resource_roles(p_at timestamp with time zone DEFAULT clock_timestamp()) RETURNS integer
    LANGUAGE plpgsql
    AS $$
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
    DELETE FROM access.current_resource_role_key WHERE route=item.route AND interval_key=item.interval_key;
    INSERT INTO access.current_resource_role_key
      SELECT route,resource_id,grant_role,subject_kind,subject_id,subject_role,erasure_key
      FROM access.resource_role_grant WHERE route=item.route AND erasure_key=item.interval_key AND valid @> anchor
      ON CONFLICT DO NOTHING;
    UPDATE access.current_resource_role_frontier SET processed_at=anchor,version=version+1
      WHERE route=item.route AND resource_id=item.resource_id;
    touched := touched+1;
  END LOOP;
  RETURN touched;
END; $$;

CREATE OR REPLACE FUNCTION access.capture_current_resource_role() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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
  -- A new interval key has no dependent rows. An update already removed its old keys above.
  IF TG_OP <> 'DELETE' THEN PERFORM access.index_current_resource_role(NEW, false); END IF;
  RETURN NULL;
END; $$;

CREATE OR REPLACE FUNCTION access.index_current_resource_role(source access.resource_role_grant, replace_existing boolean) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE anchor timestamptz;
BEGIN
  INSERT INTO access.current_resource_role_frontier(route,resource_id,processed_at)
  SELECT source.route,source.resource_id,initialized_at FROM access.current_resource_role_install WHERE singleton
  ON CONFLICT DO NOTHING;
  UPDATE access.current_resource_role_frontier SET version=version+1
  WHERE route=source.route AND resource_id=source.resource_id RETURNING processed_at INTO STRICT anchor;
  IF replace_existing THEN
    DELETE FROM access.current_resource_role_key WHERE interval_key=source.erasure_key;
    DELETE FROM access.current_resource_role_due WHERE interval_key=source.erasure_key;
  END IF;
  IF source.valid @> anchor THEN
    INSERT INTO access.current_resource_role_key VALUES
      (source.route,source.resource_id,source.grant_role,source.subject_kind,source.subject_id,source.subject_role,source.erasure_key);
  END IF;
  INSERT INTO access.current_resource_role_due
    SELECT source.route,source.resource_id,boundary,source.erasure_key
    FROM (VALUES (lower(source.valid)),(upper(source.valid))) b(boundary)
    WHERE boundary > anchor ON CONFLICT DO NOTHING;
END; $$;
