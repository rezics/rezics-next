-- migrate:up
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

-- migrate:down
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
