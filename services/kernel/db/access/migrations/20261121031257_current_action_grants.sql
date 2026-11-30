-- migrate:up
LOCK TABLE access.resource_grant IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE access.current_action_grant_install (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  epoch uuid NOT NULL DEFAULT gen_random_uuid(),
  cut bigint NOT NULL,
  after_key bigint NOT NULL DEFAULT 0,
  installed_at timestamptz NOT NULL,
  complete boolean NOT NULL DEFAULT false
);
INSERT INTO access.current_action_grant_install(cut,installed_at)
SELECT COALESCE(max(erasure_key),0),clock_timestamp() FROM access.resource_grant;

-- A routing bucket version outlives erasure without retaining a subject identity.
CREATE TABLE access.current_action_grant_frontier (
  subject_route integer PRIMARY KEY,
  version bigint NOT NULL,
  processed_at timestamptz NOT NULL
);
CREATE TABLE access.current_action_grant_key (
  subject_kind text NOT NULL,
  subject_id uuid NOT NULL,
  subject_role text NOT NULL,
  action text NOT NULL,
  route integer NOT NULL,
  resource_id uuid NOT NULL,
  interval_key bigint NOT NULL UNIQUE REFERENCES access.resource_grant(erasure_key) ON DELETE CASCADE,
  PRIMARY KEY (subject_kind,subject_id,subject_role,action,route,resource_id,interval_key)
);
CREATE TABLE access.current_action_grant_due (
  subject_kind text NOT NULL,
  subject_id uuid NOT NULL,
  subject_role text NOT NULL,
  action text NOT NULL,
  due_at timestamptz NOT NULL,
  interval_key bigint NOT NULL REFERENCES access.resource_grant(erasure_key) ON DELETE CASCADE,
  PRIMARY KEY (subject_kind,subject_id,subject_role,action,due_at,interval_key),
  UNIQUE (interval_key,due_at)
);
CREATE INDEX current_action_grant_due_work ON access.current_action_grant_due(due_at,interval_key);

CREATE FUNCTION access.advance_action_grant_frontier(p_subject uuid,p_at timestamptz DEFAULT NULL)
RETURNS timestamptz LANGUAGE sql AS $$
  INSERT INTO access.current_action_grant_frontier(subject_route,version,processed_at)
  SELECT get_byte(uuid_send(p_subject),10)*256+get_byte(uuid_send(p_subject),11),
    1,greatest(i.installed_at,p_at)
  FROM access.current_action_grant_install i WHERE i.singleton
  ON CONFLICT (subject_route) DO UPDATE SET
    version=current_action_grant_frontier.version+1,
    processed_at=greatest(current_action_grant_frontier.processed_at,EXCLUDED.processed_at)
  RETURNING processed_at;
$$;

CREATE FUNCTION access.project_action_grant(source access.resource_grant,p_at timestamptz) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO access.current_action_grant_key
  SELECT source.subject_kind,source.subject_id,source.subject_role,source.action,
    source.route,source.resource_id,source.erasure_key
  WHERE source.valid @> p_at;
$$;

CREATE FUNCTION access.index_current_action_grant(source access.resource_grant) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE anchor timestamptz;
BEGIN
  anchor := access.advance_action_grant_frontier(source.subject_id);
  DELETE FROM access.current_action_grant_key WHERE interval_key=source.erasure_key;
  DELETE FROM access.current_action_grant_due WHERE interval_key=source.erasure_key;
  PERFORM access.project_action_grant(source,anchor);
  INSERT INTO access.current_action_grant_due
  SELECT source.subject_kind,source.subject_id,source.subject_role,source.action,boundary,source.erasure_key
  FROM (VALUES (lower(source.valid)),(upper(source.valid))) b(boundary)
  WHERE isfinite(boundary) AND boundary > anchor;
END; $$;

CREATE FUNCTION access.capture_current_action_grant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF TG_OP = 'DELETE' OR OLD.subject_id IS DISTINCT FROM NEW.subject_id THEN
      PERFORM access.advance_action_grant_frontier(OLD.subject_id);
    END IF;
    DELETE FROM access.current_action_grant_key WHERE interval_key=OLD.erasure_key;
    DELETE FROM access.current_action_grant_due WHERE interval_key=OLD.erasure_key;
  END IF;
  IF TG_OP <> 'DELETE' THEN PERFORM access.index_current_action_grant(NEW); END IF;
  RETURN NULL;
END; $$;

CREATE TRIGGER current_action_grant_writer AFTER INSERT OR UPDATE OR DELETE ON access.resource_grant
FOR EACH ROW EXECUTE FUNCTION access.capture_current_action_grant();

-- Administrative replacement invalidates outstanding observations even when all rows disappear.
CREATE FUNCTION access.reset_current_action_grants() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE access.current_action_grant_install
  SET epoch=gen_random_uuid(),cut=0,after_key=0,installed_at=clock_timestamp(),complete=true
  WHERE singleton;
  DELETE FROM access.current_action_grant_frontier;
  RETURN NULL;
END; $$;
CREATE TRIGGER current_action_grant_reset AFTER TRUNCATE ON access.resource_grant
FOR EACH STATEMENT EXECUTE FUNCTION access.reset_current_action_grants();

-- One upkeep transaction consumes one exact source row or one exact pending boundary.
-- Acquire the native source row before the subject frontier, in the writer's order.
CREATE FUNCTION access.advance_current_action_grants(p_at timestamptz DEFAULT clock_timestamp()) RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE install access.current_action_grant_install; source access.resource_grant;
  item access.current_action_grant_due; anchor timestamptz;
BEGIN
  LOCK TABLE access.resource_grant IN ACCESS SHARE MODE;
  SELECT * INTO STRICT install FROM access.current_action_grant_install WHERE singleton FOR UPDATE;
  IF NOT install.complete THEN
    SELECT * INTO source FROM access.resource_grant
    WHERE erasure_key > install.after_key AND erasure_key <= install.cut
    ORDER BY erasure_key LIMIT 1 FOR SHARE;
    IF NOT FOUND THEN
      UPDATE access.current_action_grant_install SET complete=true WHERE singleton;
      RETURN true;
    END IF;
    PERFORM access.index_current_action_grant(source);
    UPDATE access.current_action_grant_install SET after_key=source.erasure_key,complete=(source.erasure_key=install.cut)
    WHERE singleton;
    RETURN true;
  END IF;

  SELECT * INTO item FROM access.current_action_grant_due
  WHERE due_at <= p_at ORDER BY due_at,interval_key LIMIT 1;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO source FROM access.resource_grant WHERE erasure_key=item.interval_key FOR SHARE;
  IF NOT FOUND THEN RETURN true; END IF;
  DELETE FROM access.current_action_grant_due WHERE interval_key=item.interval_key AND due_at=item.due_at
    AND subject_kind=item.subject_kind AND subject_id=item.subject_id AND subject_role=item.subject_role
    AND action=item.action;
  IF NOT FOUND THEN RETURN true; END IF;
  anchor := access.advance_action_grant_frontier(source.subject_id,item.due_at);
  DELETE FROM access.current_action_grant_key WHERE interval_key=source.erasure_key;
  PERFORM access.project_action_grant(source,anchor);
  RETURN true;
END; $$;

-- migrate:down
DROP TRIGGER current_action_grant_reset ON access.resource_grant;
DROP TRIGGER current_action_grant_writer ON access.resource_grant;
DROP FUNCTION access.advance_current_action_grants(timestamptz);
DROP FUNCTION access.reset_current_action_grants();
DROP FUNCTION access.capture_current_action_grant();
DROP FUNCTION access.index_current_action_grant(access.resource_grant);
DROP FUNCTION access.project_action_grant(access.resource_grant,timestamptz);
DROP FUNCTION access.advance_action_grant_frontier(uuid,timestamptz);
DROP TABLE access.current_action_grant_due,access.current_action_grant_key,
  access.current_action_grant_frontier,access.current_action_grant_install;
