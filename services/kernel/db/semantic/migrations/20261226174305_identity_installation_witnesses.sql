-- migrate:up
CREATE OR REPLACE FUNCTION semantic.prepare_identity_epoch_installation() RETURNS text
    LANGUAGE plpgsql
    AS $$
DECLARE installed record; legacy boolean;
BEGIN
  IF current_setting('transaction_isolation')<>'read committed' THEN
    RAISE EXCEPTION 'identity_epoch_installation_requires_read_committed';
  END IF;
  SELECT * INTO installed FROM semantic.identity_epoch_installation_cut WHERE partition_no=0;
  IF FOUND THEN
    IF NOT semantic.identity_epoch_installation_guards() THEN RAISE EXCEPTION 'identity_epoch_installation_unavailable'; END IF;
    RETURN installed.mode;
  END IF;
  -- Drain old writers and exclude concurrent native/legacy installation or source mutations.
  -- Enabling the deferred birth guard and committing the native proof occur under these locks.
  LOCK TABLE semantic.subject,semantic.revision,semantic.redirect,semantic.merge_member,
    semantic.account_agent_subject,semantic.identity_epoch_mapping,semantic.identity_epoch_home_gate,
    semantic.identity_epoch_dirty,semantic.identity_epoch_member_dirty,semantic.identity_epoch_bootstrap_home,
    semantic.identity_epoch_bootstrap_page IN SHARE ROW EXCLUSIVE MODE;
  SELECT * INTO installed FROM semantic.identity_epoch_installation_cut WHERE partition_no=0;
  IF FOUND THEN
    IF NOT semantic.identity_epoch_installation_guards() THEN RAISE EXCEPTION 'identity_epoch_installation_unavailable'; END IF;
    RETURN installed.mode;
  END IF;
  -- Any pending capture or retained page requires legacy closure. Check these
  -- witnesses before comparing the complete population. pending is generated
  -- from revision > captured_revision and the dirty table forbids regression.
  SELECT EXISTS (SELECT 1 FROM semantic.identity_epoch_dirty WHERE pending)
    OR EXISTS (SELECT 1 FROM semantic.identity_epoch_member_dirty)
    OR EXISTS (SELECT 1 FROM semantic.identity_epoch_bootstrap_home)
    OR EXISTS (SELECT 1 FROM semantic.identity_epoch_bootstrap_page)
    OR EXISTS (SELECT 1 FROM semantic.redirect)
    OR EXISTS (SELECT 1 FROM semantic.merge_member)
    OR EXISTS (SELECT 1 FROM semantic.account_agent_subject a WHERE NOT EXISTS (
      SELECT 1 FROM semantic.subject s WHERE (s.route,s.subject_id)=(a.route,a.subject_id)))
    INTO legacy;
  IF NOT legacy THEN
    -- Each lookup is unique by its full key. Evaluate the receipt conditions
    -- after the joins. A missing row (NULL) must also fail the birth proof.
    SELECT EXISTS (
        SELECT 1 FROM semantic.subject s
        LEFT JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(s.route,s.subject_id,1)
        LEFT JOIN semantic.identity_epoch_mapping m ON (m.route,m.original)=(s.route,s.subject_id)
        LEFT JOIN semantic.identity_epoch_home_gate g ON (g.route,g.destination,g.original)=(s.route,s.subject_id,s.subject_id)
        LEFT JOIN core.partition p ON p.partition_no=s.route/16
        WHERE (r.kind='create'
          AND r.recorded_transaction_id=m.recorded_transaction_id AND r.recorded_transaction_id=g.recorded_transaction_id
          AND r.xmin=m.xmin AND r.xmin=g.xmin AND m.origin='creation'
          AND m.terminal=s.subject_id AND m.control_group=s.subject_id AND m.control_partition=s.route/16
          AND m.owner_epoch=p.epoch AND p.write_state='active'
          AND m.epoch>0 AND g.epoch=m.epoch AND g.terminal=s.subject_id AND g.pending_job IS NULL AND g.pending_epoch IS NULL
        ) IS NOT TRUE
      ) OR EXISTS (SELECT 1 FROM semantic.revision r WHERE NOT EXISTS (
        SELECT 1 FROM semantic.subject s WHERE (s.route,s.subject_id)=(r.route,r.subject_id)))
      INTO legacy;
  END IF;
  ALTER TABLE semantic.subject ENABLE TRIGGER identity_epoch_birth_custody;
  IF NOT semantic.identity_epoch_installation_guards() THEN RAISE EXCEPTION 'identity_epoch_installation_unavailable'; END IF;
  INSERT INTO semantic.identity_epoch_installation_cut VALUES
    (0,CASE WHEN legacy THEN 'legacy' ELSE 'absence' END,pg_current_xact_id()::text);
  RETURN CASE WHEN legacy THEN 'legacy' ELSE 'absence' END;
END; $$;

-- migrate:down
CREATE OR REPLACE FUNCTION semantic.prepare_identity_epoch_installation() RETURNS text
    LANGUAGE plpgsql
    AS $$
DECLARE installed record; legacy boolean;
BEGIN
  IF current_setting('transaction_isolation')<>'read committed' THEN
    RAISE EXCEPTION 'identity_epoch_installation_requires_read_committed';
  END IF;
  SELECT * INTO installed FROM semantic.identity_epoch_installation_cut WHERE partition_no=0;
  IF FOUND THEN
    IF NOT semantic.identity_epoch_installation_guards() THEN RAISE EXCEPTION 'identity_epoch_installation_unavailable'; END IF;
    RETURN installed.mode;
  END IF;
  -- Drain old writers and exclude concurrent native/legacy installation or source mutations.
  -- Enabling the deferred birth guard and committing the native proof occur under these locks.
  LOCK TABLE semantic.subject,semantic.revision,semantic.redirect,semantic.merge_member,
    semantic.account_agent_subject,semantic.identity_epoch_mapping,semantic.identity_epoch_home_gate,
    semantic.identity_epoch_dirty,semantic.identity_epoch_member_dirty,semantic.identity_epoch_bootstrap_home,
    semantic.identity_epoch_bootstrap_page IN SHARE ROW EXCLUSIVE MODE;
  SELECT * INTO installed FROM semantic.identity_epoch_installation_cut WHERE partition_no=0;
  IF FOUND THEN
    IF NOT semantic.identity_epoch_installation_guards() THEN RAISE EXCEPTION 'identity_epoch_installation_unavailable'; END IF;
    RETURN installed.mode;
  END IF;
  -- These are complete structural source relations, not a projection/checkpoint or selected homes.
  -- A revision-1 native birth is excluded only with its actual same-transaction self custody.
  SELECT EXISTS (
    SELECT 1 FROM semantic.subject s WHERE NOT EXISTS (
      SELECT 1 FROM semantic.revision r
      JOIN semantic.identity_epoch_mapping m ON (m.route,m.original)=(r.route,r.subject_id)
      JOIN semantic.identity_epoch_home_gate g ON (g.route,g.destination,g.original)=(r.route,r.subject_id,r.subject_id)
      JOIN core.partition p ON p.partition_no=r.route/16
      WHERE r.route=s.route AND r.subject_id=s.subject_id AND r.revision=1 AND r.kind='create'
        AND r.recorded_transaction_id=m.recorded_transaction_id AND r.recorded_transaction_id=g.recorded_transaction_id
        AND r.xmin=m.xmin AND r.xmin=g.xmin AND m.origin='creation'
        AND m.terminal=r.subject_id AND m.control_group=r.subject_id AND m.control_partition=r.route/16
        AND m.owner_epoch=p.epoch AND p.write_state='active'
        AND m.epoch>0 AND g.epoch=m.epoch AND g.terminal=r.subject_id AND g.pending_job IS NULL AND g.pending_epoch IS NULL
    )
  ) OR EXISTS (SELECT 1 FROM semantic.revision r WHERE NOT EXISTS (
    SELECT 1 FROM semantic.subject s WHERE (s.route,s.subject_id)=(r.route,r.subject_id)))
    OR EXISTS (SELECT 1 FROM semantic.redirect)
    OR EXISTS (SELECT 1 FROM semantic.merge_member)
    OR EXISTS (SELECT 1 FROM semantic.account_agent_subject a WHERE NOT EXISTS (
      SELECT 1 FROM semantic.subject s WHERE (s.route,s.subject_id)=(a.route,a.subject_id)))
    OR EXISTS (SELECT 1 FROM semantic.identity_epoch_dirty WHERE revision<>captured_revision)
    OR EXISTS (SELECT 1 FROM semantic.identity_epoch_member_dirty)
    OR EXISTS (SELECT 1 FROM semantic.identity_epoch_bootstrap_home)
    OR EXISTS (SELECT 1 FROM semantic.identity_epoch_bootstrap_page)
    INTO legacy;
  ALTER TABLE semantic.subject ENABLE TRIGGER identity_epoch_birth_custody;
  IF NOT semantic.identity_epoch_installation_guards() THEN RAISE EXCEPTION 'identity_epoch_installation_unavailable'; END IF;
  INSERT INTO semantic.identity_epoch_installation_cut VALUES
    (0,CASE WHEN legacy THEN 'legacy' ELSE 'absence' END,pg_current_xact_id()::text);
  RETURN CASE WHEN legacy THEN 'legacy' ELSE 'absence' END;
END; $$;
