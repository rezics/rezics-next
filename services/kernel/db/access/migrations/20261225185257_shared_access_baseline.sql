-- migrate:up
-- Shared account and authorization state. Each store supplies its own recovery and discovery hooks.

-- Resolve SQL function bodies after their tables and peer routines are installed.
SET LOCAL check_function_bodies = false;

CREATE SCHEMA access;

CREATE FUNCTION access.account_discovery_preferences() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE access.account SET discovery_revision = discovery_revision WHERE route = OLD.route AND account_id = OLD.account_id;
  ELSE
    UPDATE access.account SET discovery_revision = discovery_revision WHERE route = NEW.route AND account_id = NEW.account_id;
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION access.advance_action_grant_frontier(p_subject uuid, p_at timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS timestamp with time zone
    LANGUAGE sql
    AS $$
  INSERT INTO access.current_action_grant_frontier(subject_route,version,processed_at)
  SELECT get_byte(uuid_send(p_subject),10)*256+get_byte(uuid_send(p_subject),11),
    1,greatest(i.installed_at,p_at)
  FROM access.current_action_grant_install i WHERE i.singleton
  ON CONFLICT (subject_route) DO UPDATE SET
    version=current_action_grant_frontier.version+1,
    processed_at=greatest(current_action_grant_frontier.processed_at,EXCLUDED.processed_at)
  RETURNING processed_at;
$$;

CREATE FUNCTION access.advance_current_action_grants(p_at timestamp with time zone DEFAULT clock_timestamp()) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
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

CREATE FUNCTION access.advance_current_resource_roles(p_at timestamp with time zone DEFAULT clock_timestamp()) RETURNS integer
    LANGUAGE plpgsql
    SET enable_seqscan TO 'off'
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

CREATE FUNCTION access.advance_operator_relation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF access.native_terminal_account_ready(OLD) AND NEW.operator_relation_version=0
     AND OLD.operator_account_id IS NULL AND NEW.operator_account_id IS NULL
     AND NEW.operator_reservation_id IS NULL
     -- The tombstone detached its operator but preserved the old reservation
     -- for the release command. Only the final pass may clear the consumed ID.
     AND NOT EXISTS (SELECT FROM access.operator_relation_slot s
       WHERE (s.route,s.subject_account_id,s.reservation_id)=(OLD.route,OLD.account_id,OLD.operator_reservation_id)) THEN
    RETURN NEW;
  END IF;
  IF NEW.operator_account_id IS DISTINCT FROM OLD.operator_account_id
     OR NEW.operator_reservation_id IS DISTINCT FROM OLD.operator_reservation_id THEN
    NEW.operator_relation_version := OLD.operator_relation_version + 1;
  ELSIF NEW.operator_relation_version IS DISTINCT FROM OLD.operator_relation_version THEN
    RAISE EXCEPTION 'Operator relation version is command owned' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TABLE access.agent_identity_intent (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    direction text NOT NULL,
    receipt_id uuid NOT NULL,
    agent_id uuid NOT NULL,
    account_kind text NOT NULL,
    catalogue_id uuid NOT NULL,
    request_id uuid,
    requested_by uuid,
    decided_by uuid,
    decision_route integer,
    decision_receipt_id uuid,
    decision_epoch integer,
    decision_position bigint,
    decision_transaction_id uuid,
    pending_receipt_id uuid NOT NULL,
    verification_receipt_id uuid,
    disposition text,
    reason text,
    release text NOT NULL,
    intent jsonb NOT NULL,
    intent_digest text NOT NULL,
    source_partition integer NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    source_transaction_id uuid NOT NULL,
    undo_job_id uuid,
    undo_job_epoch bigint,
    delivery_key text NOT NULL,
    workflow_id text NOT NULL,
    native_command_kind text NOT NULL,
    native_receipt_key text NOT NULL,
    minimized boolean DEFAULT false NOT NULL,
    CONSTRAINT agent_identity_intent_account_kind_check CHECK ((account_kind = ANY (ARRAY['actor'::text, 'organization'::text]))),
    CONSTRAINT agent_identity_intent_check CHECK ((((direction = 'account-agent.verify'::text) AND (native_command_kind = 'access.agent-verification.pending'::text)) OR ((direction = 'account-agent.unverify'::text) AND (native_command_kind = ANY (ARRAY['access.agent-verification.released'::text, 'access.agent-verification.revoked'::text, 'access.agent-verification.deleted'::text]))))),
    CONSTRAINT agent_identity_intent_check1 CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT agent_identity_intent_check2 CHECK ((source_partition = (route / 16))),
    CONSTRAINT agent_identity_intent_check3 CHECK ((((direction = 'account-agent.verify'::text) AND (request_id IS NOT NULL) AND (decision_route = 0) AND (decision_receipt_id = receipt_id) AND (decision_epoch > 0) AND (decision_position > 0) AND (decision_transaction_id = receipt_id) AND (verification_receipt_id IS NULL) AND (undo_job_id IS NULL) AND (undo_job_epoch IS NULL) AND (disposition IS NULL)) OR ((direction = 'account-agent.unverify'::text) AND (verification_receipt_id IS NOT NULL) AND (source_transaction_id = receipt_id) AND (disposition IS NOT NULL) AND (undo_job_id IS NOT NULL) AND (undo_job_epoch > 0)))),
    CONSTRAINT agent_identity_intent_check4 CHECK (((direction <> 'account-agent.verify'::text) OR (source_transaction_id = pending_receipt_id))),
    CONSTRAINT agent_identity_intent_direction_check CHECK ((direction = ANY (ARRAY['account-agent.verify'::text, 'account-agent.unverify'::text]))),
    CONSTRAINT agent_identity_intent_disposition_check CHECK ((disposition = ANY (ARRAY['released'::text, 'revoked'::text]))),
    CONSTRAINT agent_identity_intent_intent_digest_check CHECK ((intent_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT agent_identity_intent_reason_check CHECK ((char_length(reason) <= 500)),
    CONSTRAINT agent_identity_intent_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT agent_identity_intent_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT agent_identity_intent_pkey PRIMARY KEY (route, account_id, direction, receipt_id)
);

CREATE FUNCTION access.auth_consumer_retirement_ready(consumer_store text, source_row jsonb, erased_account uuid, source_role text, native_progress uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE home integer; root_version integer; barrier_at timestamptz; raw_key jsonb;
BEGIN
 IF consumer_store='workflow_approval' THEN
  IF source_role NOT IN ('actor_id','erasure_subject_id','erasure_operator_id','erasure_member_id',
    'erasure_previous_operator_id','erasure_previous_subject_id','erasure_principal_id') THEN RETURN false; END IF;
  -- Only the closed own-human credential descriptor has entirely Auth-owned
  -- consumers. Registration, deletion, membership and other business effects
  -- retain their original independent source obligations.
  IF source_row->'operation'->>'kind' IS DISTINCT FROM 'credential'
   OR source_row->'operation'->>'subjectAccountId' IS DISTINCT FROM erased_account::text
   OR source_row->>'actor_id' IS DISTINCT FROM erased_account::text
   OR NOT COALESCE(source_row->'operation'->>'purpose' IN
     ('set-password','remove-password','add-key','remove-key','add-passkey','remove-passkey'),false)
   OR source_row->>'consumed_at' IS NULL THEN RETURN false; END IF;
  raw_key := jsonb_build_array(source_row->>'route',source_row->>'approval_id');
 ELSIF consumer_store='operator_opening_receipt' THEN
  IF source_role NOT IN ('operator_account_id','subject_account_id','acting_human_id','erasure_principal_id')
   THEN RETURN false; END IF;
  -- All session/consent and narrowed credential consumers belong to the subject.
  -- Erasing only its human, operator or delegate cannot discharge a live subject.
  IF source_row->>'subject_account_id' IS DISTINCT FROM erased_account::text OR source_row->>'consumed_at' IS NULL
   OR NOT COALESCE(source_row->>'purpose'='session' OR (source_row->>'purpose'='credential-management'
     AND source_row->>'credential_purpose' IN ('set-password','remove-password','add-key','remove-key')
     AND source_row->>'credential_operation_key' IS NOT NULL
     AND source_row->>'credential_effect_reference' IS NOT NULL
     AND source_row->>'credential_effect_digest' IS NOT NULL),false) THEN RETURN false; END IF;
  raw_key := jsonb_build_array(source_row->>'route',source_row->>'operator_account_id',source_row->>'receipt_id');
 ELSIF consumer_store='credential_floor_receipt' THEN
  IF source_role<>'account_id' OR source_row->>'account_id' IS DISTINCT FROM erased_account::text THEN RETURN false; END IF;
  raw_key := jsonb_build_array(source_row->>'route',source_row->>'account_id',source_row->>'opening_receipt_id');
 ELSE RETURN false;
 END IF;
 IF source_row->>source_role IS DISTINCT FROM erased_account::text THEN RETURN false; END IF;
 SELECT p.route,e.version,e.at INTO home,root_version,barrier_at
 FROM access.erasure_native_progress p JOIN access.erasure e USING(route,account_id)
 JOIN access.erasure_progress d USING(route,account_id)
 WHERE p.progress_id=native_progress AND p.account_id=erased_account AND d.store=consumer_store AND d.role=source_role
 AND d.result->'keys' @> jsonb_build_array(raw_key)
 AND (source_row->>'route')::integer/16=p.route/16
 FOR SHARE OF p,e,d;
 IF NOT FOUND THEN RETURN false; END IF;
 IF access.lock_current_auth_receiving_closure(home,erased_account,root_version,barrier_at) IS NULL THEN RETURN false; END IF;
 -- Early transfer alone is insufficient, even if a caller prepared a locator.
 PERFORM 1 FROM access.auth_history_proof h
 WHERE h.route=home AND h.account_id=erased_account AND h.phase='copies-erased'
 AND h.version=root_version AND h.at=barrier_at FOR SHARE;
 RETURN FOUND;
END $$;

CREATE FUNCTION access.auth_erasure_cut_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Auth erasure cut is permanent'; END IF;
 IF (NEW.cut_id,NEW.participant,NEW.inventory_version,NEW.producer_version)
    IS DISTINCT FROM (OLD.cut_id,OLD.participant,OLD.inventory_version,OLD.producer_version)
    OR NEW.sealed_partitions<>OLD.sealed_partitions+1
    OR NOT EXISTS(SELECT 1 FROM access.auth_erasure_cut_partition
                  WHERE cut_id=OLD.cut_id AND partition_no=OLD.sealed_partitions) THEN
  RAISE EXCEPTION 'Auth erasure cut must advance by one retained native partition' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION access.auth_erasure_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 RAISE EXCEPTION 'Auth erasure source evidence is permanent and immutable' USING ERRCODE='23514';
END; $$;

CREATE FUNCTION access.auth_erasure_index_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF (TG_OP='UPDATE' AND OLD.auth_obligation_indexed AND NOT NEW.auth_obligation_indexed)
    OR (NEW.auth_obligation_indexed AND NOT EXISTS(
      SELECT 1 FROM access.auth_erasure_obligation WHERE route=NEW.route AND account_id=NEW.account_id)) THEN
  RAISE EXCEPTION 'Auth erasure index cannot discard source evidence' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION access.auth_erasure_live_partition_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'Auth live enrollment is permanent' USING ERRCODE='23514';
 END IF;
 IF TG_OP='INSERT' THEN
  IF NOT NEW.lineage_valid OR NEW.enrollment_floor<>NEW.enrolled_through OR NOT EXISTS(
   SELECT 1 FROM access.auth_erasure_source s JOIN core.partition p USING(partition_no)
    WHERE s.partition_no=NEW.partition_no AND s.initialized AND s.head=NEW.enrolled_through
     AND (s.generation,s.source_epoch,s.source_owner)=(NEW.generation,NEW.source_epoch,NEW.source_owner)
     AND p.write_state='active' AND p.epoch=s.source_epoch AND p.node=s.source_owner) THEN
   RAISE EXCEPTION 'Auth live enrollment requires current native source' USING ERRCODE='23514';
  END IF;
 ELSE
  IF (NEW.partition_no,NEW.generation,NEW.source_epoch,NEW.source_owner,NEW.enrollment_floor)
    IS DISTINCT FROM (OLD.partition_no,OLD.generation,OLD.source_epoch,OLD.source_owner,OLD.enrollment_floor)
    OR NEW.enrolled_through<>OLD.enrolled_through+1 OR (NOT OLD.lineage_valid AND NEW.lineage_valid)
    OR NOT EXISTS(SELECT 1 FROM access.auth_erasure_obligation
                  WHERE partition_no=NEW.partition_no AND ordinal=NEW.enrolled_through) THEN
   RAISE EXCEPTION 'Auth live enrollment cannot repin, skip or regress' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION access.auth_erasure_live_subscription_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NOT EXISTS(
  SELECT 1 FROM access.auth_erasure_cut_partition c
   JOIN access.auth_erasure_source s USING(partition_no)
   JOIN core.partition p USING(partition_no)
   JOIN access.auth_erasure_live_partition l USING(partition_no)
  WHERE c.cut_id=NEW.cut_id AND c.partition_no=NEW.partition_no
   AND (c.generation,c.source_epoch,c.source_owner,c.high_water)=
       (NEW.generation,NEW.source_epoch,NEW.source_owner,NEW.high_water)
   AND (s.generation,s.source_epoch,s.source_owner)=(c.generation,c.source_epoch,c.source_owner)
   AND (l.generation,l.source_epoch,l.source_owner)=(c.generation,c.source_epoch,c.source_owner)
   AND s.initialized AND s.head=NEW.arm_high_water AND l.enrolled_through=s.head AND l.lineage_valid
   AND p.write_state='active' AND p.epoch=c.source_epoch AND p.node=c.source_owner AND p.position>=c.source_position
   AND NOT EXISTS(SELECT 1 FROM access.auth_erasure_obligation o
                  WHERE o.partition_no=c.partition_no AND o.minimum_authn_epoch IS NULL)) THEN
  RAISE EXCEPTION 'Auth live subscription requires retained native cut and enrollment' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION access.auth_erasure_producer() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 PERFORM access.capture_auth_erasure_obligation(NEW.route,NEW.account_id,true);
 RETURN NEW;
END; $$;

CREATE FUNCTION access.auth_erasure_source_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Auth erasure source is permanent'; END IF;
 IF (NEW.partition_no,NEW.generation,NEW.source_epoch,NEW.source_owner)
    IS DISTINCT FROM (OLD.partition_no,OLD.generation,OLD.source_epoch,OLD.source_owner)
    OR NEW.head<OLD.head OR (OLD.initialized AND NOT NEW.initialized) THEN
  RAISE EXCEPTION 'Auth erasure source cannot change lineage or regress' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION access.auth_receiving_closure_insert_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE s access.auth_erasure_source; b access.auth_receiving_control; original_receipt uuid;
BEGIN
 SELECT source.* INTO s FROM core.partition p JOIN access.auth_erasure_source source USING(partition_no)
 WHERE p.partition_no=NEW.route/16 AND p.write_state='active' AND source.initialized
 AND octet_length(source.source_owner)<=256
 AND p.epoch=source.source_epoch AND p.node=source.source_owner FOR SHARE OF p,source;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Auth current receiving closure unavailable' USING ERRCODE='23514';
 END IF;
 SELECT * INTO b FROM access.auth_receiving_control WHERE partition_no=NEW.route/16 AND state='active'
 AND source_generation=s.generation AND source_epoch=s.source_epoch AND source_owner=s.source_owner
 AND revision=NEW.control_revision
 AND (requested_restore IS NULL OR requested_restore=restore_generation) FOR SHARE;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Auth current receiving closure unavailable' USING ERRCODE='23514';
 END IF;
 SELECT original.receipt_id INTO original_receipt FROM access.account account
 JOIN access.erasure e USING(route,account_id)
 JOIN access.auth_erasure_obligation original USING(route,account_id)
 WHERE account.route=NEW.route AND account.account_id=NEW.account_id AND account.state='deleted' AND account.authn_fenced
 AND original.minimum_authn_epoch IS NOT NULL AND account.minimum_authn_epoch>=original.minimum_authn_epoch
 AND e.version=NEW.version AND e.at=NEW.at AND original.version=e.version AND original.at=e.at
 FOR SHARE OF account,e,original;
 IF NOT FOUND OR NEW.source_receipt_id IS DISTINCT FROM original_receipt OR NEW.continuation_id IS NULL
    OR NEW.published_xid<>pg_current_xact_id() THEN
  RAISE EXCEPTION 'Auth receiving source receipt mismatch' USING ERRCODE='23514';
 END IF;
 PERFORM 1 FROM access.auth_receiving_obligation o JOIN access.auth_history_proof h USING(route,account_id)
 WHERE o.route=NEW.route AND o.account_id=NEW.account_id AND o.partition_no=NEW.route/16
 AND o.version=NEW.version AND o.at=NEW.at AND o.custody_revision=b.revision
 AND o.physical_closure=NEW.physical_closure AND o.receiving_closure=NEW.receiving_closure
 AND h.phase='native-consumed' AND h.version=NEW.version AND h.at=NEW.at
 AND h.continuation_id=NEW.continuation_id AND h.receipt_id=NEW.source_receipt_id FOR SHARE OF o,h;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Auth receiving custody unavailable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION access.auth_receiving_control_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Auth receiving control is permanent'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'owner-unavailable' OR NEW.revision<>1 OR NEW.database_identity IS NOT NULL
    OR NEW.receiving_incarnation IS NOT NULL OR NEW.restore_generation IS NOT NULL
    OR NEW.owner_installation IS NOT NULL OR NEW.writer_fence IS NOT NULL THEN
   RAISE EXCEPTION 'Auth receiving registration cannot install physical ownership';
  END IF;
 ELSE
  IF (NEW.partition_no,NEW.source_generation,NEW.source_epoch,NEW.source_owner)
    IS DISTINCT FROM (OLD.partition_no,OLD.source_generation,OLD.source_epoch,OLD.source_owner)
    OR NEW.revision<>OLD.revision+1 THEN
   RAISE EXCEPTION 'Auth receiving transition must preserve Source and advance its fence';
  END IF;
  -- No original physical-owner installation ABI exists here. Invalidation is
  -- implemented; activation must be integrated by the original owner, replacing
  -- this refusal with its genuine owner-record validation, never a session flag.
  IF NEW.state='active' THEN
   RAISE EXCEPTION 'Auth original physical-owner installation unavailable';
  END IF;
  IF (NEW.database_identity,NEW.receiving_incarnation,NEW.restore_generation,NEW.owner_installation,NEW.writer_fence)
   IS DISTINCT FROM (OLD.database_identity,OLD.receiving_incarnation,OLD.restore_generation,OLD.owner_installation,OLD.writer_fence) THEN
   RAISE EXCEPTION 'Auth invalidation cannot install physical ownership';
  END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION access.auth_receiving_control_source_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 PERFORM 1 FROM core.partition p JOIN access.auth_erasure_source s USING(partition_no)
 WHERE p.partition_no=NEW.partition_no AND p.write_state='active' AND s.initialized
 AND octet_length(s.source_owner)<=256 AND p.epoch=s.source_epoch AND p.node=s.source_owner
 AND s.generation=NEW.source_generation AND s.source_epoch=NEW.source_epoch AND s.source_owner=NEW.source_owner
 FOR SHARE OF p,s;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Auth receiving registration Source mismatch' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION access.auth_receiving_obligation_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Auth receiving obligation is permanent'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.custody_revision IS NOT NULL OR NEW.physical_closure IS NOT NULL OR NEW.receiving_closure IS NOT NULL THEN
   RAISE EXCEPTION 'Auth receiving registration cannot assert physical custody';
  END IF;
 ELSE
  IF (NEW.route,NEW.account_id,NEW.version,NEW.at,NEW.partition_no)
   IS DISTINCT FROM (OLD.route,OLD.account_id,OLD.version,OLD.at,OLD.partition_no) THEN
   RAISE EXCEPTION 'Auth receiving obligation root is immutable';
  END IF;
  IF (NEW.custody_revision,NEW.physical_closure,NEW.receiving_closure)
   IS DISTINCT FROM (OLD.custody_revision,OLD.physical_closure,OLD.receiving_closure) THEN
   RAISE EXCEPTION 'Auth original physical receiving custody operation unavailable';
  END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION access.auth_receiving_obligation_root_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 PERFORM 1 FROM access.account a JOIN access.erasure e USING(route,account_id)
 JOIN access.auth_erasure_obligation o USING(route,account_id)
 WHERE a.route=NEW.route AND a.account_id=NEW.account_id AND NEW.partition_no=NEW.route/16
 AND a.state='deleted' AND a.authn_fenced AND o.minimum_authn_epoch IS NOT NULL
 AND a.minimum_authn_epoch>=o.minimum_authn_epoch AND e.version=NEW.version AND e.at=NEW.at
 AND o.version=e.version AND o.at=e.at FOR SHARE OF a,e,o;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Auth receiving registration barrier mismatch' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION access.capture_auth_erasure_obligation(r integer, a uuid, native boolean) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE source access.auth_erasure_source; root access.erasure; terminal access.account;
 original access.lifecycle_fence_receipt; candidate access.lifecycle_fence_receipt; found_count integer:=0;
BEGIN
 -- Even while source lineage recovery is pending, current native deletion still
 -- commits and retains its exact obligation in the same ordinal feed. It cannot
 -- relabel the old source epoch or release a stale cut.
 source:=access.lock_auth_erasure_source(r/16,NOT native);
 SELECT * INTO root FROM access.erasure WHERE route=r AND account_id=a FOR UPDATE;
 IF NOT FOUND OR root.auth_obligation_indexed THEN RETURN; END IF;
 SELECT * INTO terminal FROM access.account WHERE route=r AND account_id=a;
 -- A receipt's original native tombstone kind is retained independently of the
 -- mutable current floor. Never infer the original floor from terminal or T.
 FOR candidate IN SELECT * FROM access.lifecycle_fence_receipt
  WHERE route=r AND account_id=a AND kind='tombstone' LIMIT 2
 LOOP
  found_count:=found_count+1; original:=candidate;
 END LOOP;
 IF found_count<>1 OR terminal.state<>'deleted' OR NOT terminal.authn_fenced
    OR terminal.minimum_authn_epoch<original.minimum_authn_epoch THEN
  original.minimum_authn_epoch:=NULL; original.receipt_id:=NULL;
 ELSIF native THEN
  -- New native capture must belong to the actual tombstone transaction, not a
  -- later read/relabel of the current floor or a fabricated old receipt.
  IF NOT EXISTS(SELECT 1 FROM access.lifecycle_fence_receipt f
     WHERE f.route=r AND f.account_id=a AND f.receipt_id=original.receipt_id
       AND f.transaction_id=terminal.transaction_id AND f.xmin=pg_current_xact_id()::xid)
     OR terminal.fence_receipt_id<>original.receipt_id THEN
   original.minimum_authn_epoch:=NULL; original.receipt_id:=NULL;
  END IF;
 END IF;
 UPDATE access.auth_erasure_source SET head=head+1 WHERE partition_no=r/16 RETURNING * INTO source;
 INSERT INTO access.auth_erasure_obligation(partition_no,ordinal,route,account_id,version,at,minimum_authn_epoch,receipt_id)
 VALUES(r/16,source.head,r,a,root.version,root.at,original.minimum_authn_epoch,original.receipt_id);
 UPDATE access.erasure SET auth_obligation_indexed=true WHERE route=r AND account_id=a;
END; $$;

CREATE FUNCTION access.capture_current_action_grant() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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

CREATE FUNCTION access.capture_current_resource_role() RETURNS trigger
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
  IF TG_OP <> 'DELETE' THEN
    PERFORM access.index_current_resource_role(NEW, false, TG_OP = 'INSERT');
  END IF;
  RETURN NULL;
END; $$;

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

CREATE FUNCTION access.capture_resource_role_provenance() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r access.resource_role_grant; i access.resource_initialization; native_tx uuid;
BEGIN
 IF TG_OP='DELETE' THEN r:=OLD; ELSE r:=NEW; END IF;
 IF r.subject_kind<>'identity' OR r.subject_role<>'' THEN RETURN r; END IF;
 SELECT * INTO i FROM access.resource_initialization WHERE route=r.route AND resource_id=r.resource_id;
 IF NOT FOUND THEN RETURN r; END IF;
 native_tx:=coalesce(nullif(current_setting('access.role_native_transaction',true),'' )::uuid,r.transaction_id);
 INSERT INTO access.resource_role_provenance(route,resource_id,resource_type,original_creator,account_id,
   grant_role,valid,side,grant_transaction,source_transaction)
 VALUES(r.route,r.resource_id,i.resource_type,i.creator_id,r.subject_id,r.grant_role,r.valid,
   CASE WHEN TG_OP='DELETE' THEN 'former' ELSE 'new' END,r.transaction_id,native_tx);
 RETURN r;
END; $$;

CREATE FUNCTION access.classify_non_context_role_provenance() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.delivery := 'not-applicable';
  RETURN NEW;
END;
$$;

CREATE FUNCTION access.close_membership_authority(p_route integer, p_organization_id uuid, p_member_id uuid, p_at timestamp with time zone, p_transaction_id uuid) RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE
  target record;
  changed integer := 0;
  overlapping CURSOR FOR
    SELECT m.valid
    FROM access.organization_member m
    WHERE m.route = p_route AND m.organization_id = p_organization_id
      AND m.member_account_id = p_member_id
      AND m.valid && tstzrange(p_at, NULL, '[)')
    -- Retain the native GiST traversal; all matching routes have distance zero.
    ORDER BY m.route <-> p_route
    FOR UPDATE;
BEGIN
  OPEN overlapping;
  LOOP
    FETCH overlapping INTO target;
    EXIT WHEN NOT FOUND;

    IF lower_inf(target.valid) OR lower(target.valid) < p_at THEN
      UPDATE access.organization_member
      SET valid = tstzrange(lower(target.valid), p_at,
                            CASE WHEN lower_inc(target.valid) THEN '[)' ELSE '()' END),
          transaction_id = p_transaction_id
      WHERE CURRENT OF overlapping;
    ELSE
      -- Including lower = T: delete rather than construct an empty range.
      DELETE FROM access.organization_member WHERE CURRENT OF overlapping;
    END IF;
    changed := changed + 1;
  END LOOP;
  CLOSE overlapping;
  RETURN changed;
END;
$$;

CREATE FUNCTION access.committed_continuation_completion_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='DELETE' AND access.native_erasure_delete_ready(TG_TABLE_NAME,to_jsonb(OLD)) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Committed continuation completions are immutable';
END;
$$;

CREATE FUNCTION access.committed_continuation_entries(value jsonb, minimum integer, maximum integer, completed boolean) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $_$
  SELECT jsonb_typeof(value) = 'array'
    AND jsonb_array_length(value) BETWEEN minimum AND maximum
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(value) AS elem
      WHERE jsonb_typeof(elem) <> 'object'
        OR (SELECT count(*) FROM jsonb_object_keys(elem) AS object_key) <> CASE WHEN completed THEN 5 ELSE 4 END
        OR COALESCE(elem->>'step', '') !~ '^[a-z][a-z0-9-]{0,63}$'
        OR COALESCE(length(elem->>'target'), 0) NOT BETWEEN 1 AND 128
        OR COALESCE(length(elem->>'key'), 0) NOT BETWEEN 1 AND 240
        OR COALESCE(elem->>'digest', '') !~ '^[0-9a-f]{64}$'
        OR (completed AND COALESCE(elem->>'receiptId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
        OR (NOT completed AND jsonb_exists(elem, 'receiptId'))
    );
$_$;

CREATE FUNCTION access.committed_continuation_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (to_jsonb(OLD) - 'expires_at' - 'completions') = (to_jsonb(NEW) - 'expires_at' - 'completions')
    AND (
      (OLD.expires_at = NEW.expires_at
        AND jsonb_array_length(NEW.completions) = jsonb_array_length(OLD.completions) + 1
        AND NEW.completions @> OLD.completions)
      OR (NEW.completions = OLD.completions AND NEW.expires_at > OLD.expires_at AND NEW.expires_at > OLD.created_at)
    )
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Committed continuations are immutable';
END;
$$;

CREATE FUNCTION access.deliver_resource_role_provenance() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 PERFORM access.try_deliver_resource_role_provenance(NEW.route,NEW.occurrence);
 RETURN NEW;
END; $$;

CREATE FUNCTION access.discovery_population_current(original pg_snapshot) RETURNS boolean
    LANGUAGE sql STABLE STRICT
    AS $$
  SELECT NOT EXISTS (SELECT FROM access.discovery_missing_home)
    AND NOT EXISTS (SELECT FROM access.account_discovery_population WHERE revision <= 0 OR claim_revision <= 0)
    AND NOT EXISTS (
    SELECT FROM access.account_discovery_population WHERE last_discovery_transaction >= pg_snapshot_xmax(original)
  ) AND NOT EXISTS (
    SELECT FROM pg_snapshot_xip(original) pending(id)
    JOIN access.account_discovery_population census ON census.last_discovery_transaction = pending.id
  )
$$;

CREATE FUNCTION access.enroll_auth_erasure_live() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 -- capture_auth_erasure_obligation already holds the native home/source locks.
 -- A changed home keeps ordinary deletion working, but poisons this old lineage
 -- permanently until an actual native lineage handoff is implemented by its owner.
 UPDATE access.auth_erasure_live_partition l SET enrolled_through=NEW.ordinal,
  lineage_valid=l.lineage_valid AND EXISTS(
   SELECT 1 FROM access.auth_erasure_source s JOIN core.partition p USING(partition_no)
    WHERE s.partition_no=NEW.partition_no AND s.head=NEW.ordinal
     AND (s.generation,s.source_epoch,s.source_owner)=(l.generation,l.source_epoch,l.source_owner)
     AND p.write_state='active' AND p.epoch=l.source_epoch AND p.node=l.source_owner)
 WHERE l.partition_no=NEW.partition_no;
 RETURN NEW;
END; $$;

CREATE FUNCTION access.erasure_entry_account(step text, target text) RETURNS uuid
    LANGUAGE sql IMMUTABLE
    AS $$
 SELECT CASE
   WHEN step IN ('erase-auth-owner','revoke-auth-sessions','operator-responsibility-page','operator-unfence-page')
     THEN target::uuid
   WHEN step IN ('retire-operator','release-operator','fence','unfence') THEN split_part(target,':',1)::uuid
 END;
$$;

CREATE FUNCTION access.erasure_requested_principal(value text) RETURNS uuid
    LANGUAGE sql IMMUTABLE
    AS $_$
  SELECT CASE WHEN value ~ '^urn:rezics:request:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    THEN split_part(value, ':', 4)::uuid END;
$_$;

CREATE FUNCTION access.guard_account_creation_time() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NEW.created_at IS DISTINCT FROM OLD.created_at AND NOT (NEW.created_at IS NULL AND access.native_terminal_account_ready(OLD)) THEN
  RAISE EXCEPTION 'Account creation time is immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;

CREATE FUNCTION access.guard_account_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.account_id IS DISTINCT FROM OLD.account_id
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.route IS DISTINCT FROM OLD.route THEN
    RAISE EXCEPTION 'Account ID, kind and route are immutable' USING ERRCODE = '23514';
  END IF;
  IF NEW.minimum_authn_epoch < OLD.minimum_authn_epoch THEN
    RAISE EXCEPTION 'Authentication epoch floor cannot decrease' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION access.guard_assignment_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.revoked_at IS NOT NULL OR (NEW.issued_valid IS NOT NULL AND NEW.issued_valid IS DISTINCT FROM NEW.valid) THEN
      RAISE EXCEPTION 'Assignment must begin with its original validity' USING ERRCODE = '23514';
    END IF;
    NEW.issued_valid := NEW.valid;
  ELSE
    IF ROW(NEW.route, NEW.principal_id, NEW.request_id, NEW.creator_principal_id, NEW.issued_valid, NEW.transaction_id)
       IS DISTINCT FROM
       ROW(OLD.route, OLD.principal_id, OLD.request_id, OLD.creator_principal_id, OLD.issued_valid, OLD.transaction_id)
       OR (OLD.creator_principal_id IS NOT NULL AND NEW.assigned_actor_id IS DISTINCT FROM OLD.assigned_actor_id)
       OR (OLD.revoked_at IS NOT NULL AND ROW(NEW.revoked_at, NEW.valid) IS DISTINCT FROM ROW(OLD.revoked_at, OLD.valid))
       OR (OLD.creator_principal_id IS NOT NULL AND NEW.revoked_at IS NULL AND NEW.valid IS DISTINCT FROM OLD.valid)
       OR (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL
           AND NEW.valid IS DISTINCT FROM OLD.valid * tstzrange(NULL, NEW.revoked_at, '[)')) THEN
      RAISE EXCEPTION 'Assignment identity and revocation are immutable' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- An indexed command coordinate survives payload minimization. Check the
-- consumer's exact original event, including both asynchronous owners when
-- a suspension actually published a continuation.
CREATE FUNCTION access.governance_command_ready(r integer, a uuid, tx uuid, receipt uuid, root_id uuid,
                                              operation text, event_type text) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
 SELECT EXISTS (
   SELECT FROM core.receipt b
   JOIN core.outbox o USING (partition_no,epoch,position)
   JOIN core.consumer_checkpoint d ON d.partition_no=b.partition_no AND d.consumer='effects'
   WHERE b.partition_no=r/16 AND b.transaction_id=tx AND b.command_kind=operation
     AND b.principal_kind='account' AND o.event_seq=0 AND o.type=event_type
     AND d.position>=b.position AND d.epoch>=b.epoch
     AND (o.payload_state='minimized' OR
       (o.subject=a::text AND o.data->>'accountId'=a::text
         AND (receipt IS NULL OR o.data->>'receiptId'=receipt::text)
         AND (operation<>'access.operator.subject-unfenced' OR o.data->'lifted'='true'::jsonb)
         AND (operation LIKE 'access.operator.%' OR (o.data ? 'continuationOperationKey')=(root_id IS NOT NULL))))
     AND NOT EXISTS (SELECT FROM core.history_event_consumer h
       WHERE (h.partition_no,h.position,h.event_seq)=(o.partition_no,o.position,0) AND h.state='open')
     AND (root_id IS NULL OR (
       (operation<>'access.account.suspend' OR EXISTS (
         SELECT FROM core.history_event_consumer h
         WHERE (h.partition_no,h.position,h.event_seq,h.consumer)=(o.partition_no,o.position,0,'suspension_auth')
           AND h.workflow_id=concat('fx:',o.epoch,':',o.partition_no,':',o.position,':0:suspension_auth')
           AND h.state='completed' AND h.coordinate_only))
       AND CASE WHEN to_regclass('platform_control.installation') IS NOT NULL THEN EXISTS (
         SELECT FROM core.history_event_consumer h
         WHERE (h.partition_no,h.position,h.event_seq,h.consumer)=(o.partition_no,o.position,0,'operator_fence')
           AND h.workflow_id=concat('fx:',o.epoch,':',o.partition_no,':',o.position,':0:operator_fence')
           AND h.state='completed' AND h.coordinate_only)
       ELSE EXISTS (SELECT FROM access.governance_delivery g
         WHERE g.route=r AND g.transaction_id=tx AND g.continuation_id=root_id) END
     ))
 );
$$;

-- Both sides of one suspension must be done before draining either root.
-- Keep matching by the same pair after the first root has been consumed.
CREATE FUNCTION access.reinstated_consumer_ready(r integer, a uuid, receipt uuid, root_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
 SELECT EXISTS (
   SELECT FROM access.reinstated_fence x
   JOIN access.lifecycle_fence_receipt f USING (route,account_id,receipt_id)
   JOIN access.auth_erasure_obligation o USING (route,account_id)
   WHERE x.route=r AND x.account_id=a AND o.receipt_id IS NOT NULL
     AND f.kind='fence' AND f.barrier_purpose IS NULL AND f.prior_operator_account_id IS NULL
     AND o.minimum_authn_epoch>f.minimum_authn_epoch
     AND ((x.receipt_id=receipt AND (root_id IS NULL OR x.source_continuation=root_id))
       OR (x.release_receipt_id=receipt AND x.release_continuation=root_id))
     AND CASE WHEN f.operator_account_id IS NULL THEN
       x.release_receipt_id IS NOT NULL
       AND access.governance_command_ready(r,a,f.transaction_id,f.receipt_id,x.source_continuation,
         'access.account.suspend','com.rezics.access.account.suspended.v1')
       AND access.governance_command_ready(r,a,x.release_transaction_id,x.release_receipt_id,x.release_continuation,
         'access.account.reinstate','com.rezics.access.account.reinstated.v1')
       ELSE root_id IS NULL AND x.release_receipt_id IS NULL
         AND f.operator_continuation_id=x.source_continuation
         AND access.governance_command_ready(r,a,f.transaction_id,f.receipt_id,NULL,
           'access.operator.subject-fenced','com.rezics.access.operator.subject-fenced.v1')
         AND access.governance_command_ready(r,a,x.release_transaction_id,NULL,NULL,
           'access.operator.subject-unfenced','com.rezics.access.operator.subject-unfenced.v1')
       END
 );
$$;

-- The caller and the BEFORE DELETE trigger use this same locked decision.
-- Current custody always belongs to the deletion, never to a prior fence.
CREATE FUNCTION access.fence_release_ready(r integer, a uuid, receipt uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE original uuid; current_closure jsonb; fence_kind text;
BEGIN
 SELECT o.receipt_id,access.lock_current_auth_receiving_closure(r,a,e.version,e.at),f.kind
 INTO original,current_closure,fence_kind
 FROM access.erasure e JOIN access.auth_erasure_obligation o USING (route,account_id,version,at)
 JOIN access.lifecycle_fence_receipt f USING (route,account_id)
 WHERE e.route=r AND e.account_id=a AND f.receipt_id=receipt;
 IF NOT FOUND OR original IS NULL OR current_closure->>'sourceReceiptId' IS DISTINCT FROM original::text THEN
   RETURN false;
 END IF;
 IF fence_kind='tombstone' THEN RETURN original=receipt; END IF;
 RETURN access.reinstated_consumer_ready(r,a,receipt,NULL)
   AND NOT EXISTS (
     SELECT FROM access.reinstated_fence x JOIN access.committed_continuation c
       ON c.route=x.route AND c.account_id=x.account_id
         AND c.barrier_receipt_id IN (x.receipt_id,x.release_receipt_id)
     WHERE x.route=r AND x.account_id=a AND x.receipt_id=receipt
   );
END $$;

CREATE FUNCTION access.guard_auth_receiving_witness() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF access.fence_release_ready(OLD.route,OLD.account_id,OLD.receipt_id) IS NOT TRUE THEN
  RAISE EXCEPTION 'Auth current receiving closure unavailable' USING ERRCODE='23514';
 END IF;
 RETURN OLD;
END $$;

CREATE FUNCTION access.guard_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Erasure records are permanent' USING ERRCODE = '23514';
  END IF;
  IF NEW.route IS DISTINCT FROM OLD.route OR NEW.account_id IS DISTINCT FROM OLD.account_id
     OR NEW.version IS DISTINCT FROM OLD.version OR NEW.at IS DISTINCT FROM OLD.at
     OR (OLD.completed_at IS NOT NULL AND NEW.completed_at IS DISTINCT FROM OLD.completed_at) THEN
    RAISE EXCEPTION 'Erasure records cannot reopen or change identity' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION access.guard_erasure_acknowledgement() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  store text;
  resolved jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Erasure acknowledgements are immutable' USING ERRCODE = '23514';
  END IF;
  IF NEW.route IS DISTINCT FROM OLD.route OR NEW.account_id IS DISTINCT FROM OLD.account_id
     OR NEW.participant IS DISTINCT FROM OLD.participant OR NEW.outcome IS DISTINCT FROM OLD.outcome
     OR NEW.retained IS DISTINCT FROM OLD.retained OR NOT (NEW.resolutions @> OLD.resolutions) THEN
    RAISE EXCEPTION 'Erasure acknowledgements are immutable' USING ERRCODE = '23514';
  END IF;
  FOR store, resolved IN SELECT key, value FROM jsonb_each(NEW.resolutions) LOOP
    IF jsonb_typeof(resolved) <> 'string' OR NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(NEW.retained) x
      WHERE x->>'store' = store AND (x->>'expiresAt')::timestamptz <= (resolved #>> '{}')::timestamptz
    ) THEN
      RAISE EXCEPTION 'Invalid retention resolution' USING ERRCODE = '23514';
    END IF;
  END LOOP;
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

CREATE FUNCTION access.guard_identity_technical_source() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 RAISE EXCEPTION 'Accepted Accounts technical custody requires its native consumer release';
END; $$;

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

CREATE FUNCTION access.guard_lifecycle_responsibility() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ((NEW.operator_account_id IS DISTINCT FROM OLD.operator_account_id AND NEW.operator_account_id IS NOT NULL)
      OR (NEW.state = 'deleted' AND OLD.state <> 'deleted'))
     AND EXISTS (SELECT 1 FROM access.lifecycle_coordination
                 WHERE route = OLD.route AND account_id = OLD.account_id) THEN
    RAISE EXCEPTION 'Unresolved account responsibility' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION access.guard_live_copy_gate() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.outcome='applying' AND NEW.outcome IN ('applied','superseded')
   AND (to_jsonb(OLD)-'outcome')=(to_jsonb(NEW)-'outcome') THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.outcome<>'applying' AND NOT OLD.retired AND NEW.retired
   AND NEW.effect_key IS NULL AND NEW.payload IS NULL AND NEW.roles IS NULL
   AND (to_jsonb(OLD)-'effect_key'-'payload'-'roles'-'retired')=(to_jsonb(NEW)-'effect_key'-'payload'-'roles'-'retired')
   AND current_setting('rezics.erasure_progress',true) IS NOT NULL THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Live copy receiver result is immutable' USING ERRCODE='23514';
END; $$;

CREATE FUNCTION access.guard_live_copy_hold() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.result_id IS NOT NULL OR NOT EXISTS(SELECT 1 FROM access.live_copy_role_gate g
   WHERE (g.route,g.source_domain,g.transition_id,g.role_index)=(NEW.route,NEW.source_domain,NEW.transition_id,NEW.role_index)
   AND g.result_id IS NULL) THEN RAISE EXCEPTION 'Live copy role gate is closed' USING ERRCODE='23514'; END IF;
  PERFORM 1 FROM access.account a WHERE a.route=NEW.route AND a.account_id=NEW.account_id
    AND a.state='active' AND NOT a.authn_fenced FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Live copy requires an active native role account' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM access.live_copy_domain d JOIN core.partition p USING(partition_no)
    WHERE d.partition_no=NEW.route>>4 AND d.domain_id=NEW.account_domain AND d.state='active'
      AND (d.node,d.epoch)=(p.node,p.epoch) AND p.write_state='active') THEN
   RAISE EXCEPTION 'Live copy account domain unavailable' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' AND OLD.result_id IS NULL AND NEW.result_id IS NOT NULL
   AND (to_jsonb(OLD)-'result_id'-'outcome')=(to_jsonb(NEW)-'result_id'-'outcome') THEN RETURN NEW; END IF;
 IF TG_OP='DELETE' AND OLD.result_id IS NOT NULL AND current_setting('rezics.erasure_progress',true) IS NOT NULL THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'Live copy hold identity and terminal result are immutable' USING ERRCODE='23514';
END; $$;

CREATE FUNCTION access.guard_live_copy_inventory() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE closed boolean;
BEGIN
 INSERT INTO access.live_copy_seal(partition_no,account_id) VALUES(NEW.route>>4,NEW.account_id) ON CONFLICT DO NOTHING;
 SELECT sealed INTO STRICT closed FROM access.live_copy_seal WHERE partition_no=NEW.route>>4 AND account_id=NEW.account_id FOR SHARE;
 IF closed THEN RAISE EXCEPTION 'Live copy inventory sealed for account erasure' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION access.guard_live_copy_role_gate() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.result_id IS NULL AND NEW.result_id IS NOT NULL
  AND (to_jsonb(OLD)-'result_id'-'outcome')=(to_jsonb(NEW)-'result_id'-'outcome') THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Live copy role closure is immutable' USING ERRCODE='23514';
END; $$;

CREATE FUNCTION access.guard_live_copy_transition() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.state='pending' AND NEW.state='pending'
  AND (to_jsonb(OLD)-'next_run')=(to_jsonb(NEW)-'next_run') THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.state='pending' AND NEW.state='complete' AND NEW.result_id IS NOT NULL
  AND (to_jsonb(OLD)-'state'-'result_id'-'outcome'-'next_run')=(to_jsonb(NEW)-'state'-'result_id'-'outcome'-'next_run') THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.state='complete' AND NEW.state='retired' AND NEW.payload IS NULL AND NEW.roles IS NULL
  AND NEW.effect_key=jsonb_build_object('retired',OLD.transition_id)
  AND (to_jsonb(OLD)-'state'-'payload'-'roles'-'effect_key')=(to_jsonb(NEW)-'state'-'payload'-'roles'-'effect_key')
  AND current_setting('rezics.erasure_progress',true) IS NOT NULL THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Live copy original source and effect are immutable' USING ERRCODE='23514';
END; $$;

CREATE FUNCTION access.guard_membership_inverse() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM access.membership_inverse_terminal t
    WHERE t.route = OLD.route AND t.account_id = OLD.account_id
      AND t.kind = OLD.kind AND t.group_id = OLD.group_id
      AND t.reservation_id = OLD.reservation_id
      AND t.reservation_transaction_id = OLD.transaction_id
  ) THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    -- Rotation keeps the logical membership and cap slot, but retires only a
    -- reservation whose immutable authoritative terminal proof was verified.
    IF NEW.route = OLD.route AND NEW.account_id = OLD.account_id
      AND NEW.kind = OLD.kind AND NEW.group_id = OLD.group_id
      AND NEW.reservation_id <> OLD.reservation_id THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'Membership inverse requires verified terminal compensation' USING ERRCODE = '23514';
END;
$$;

CREATE FUNCTION access.guard_membership_terminal() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='DELETE' AND access.native_erasure_delete_ready(TG_TABLE_NAME,to_jsonb(OLD)) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Membership terminal proof is immutable' USING ERRCODE = '23514';
END;
$$;

CREATE FUNCTION access.guard_native_continuation_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NOT access.native_erasure_delete_ready(TG_TABLE_NAME,to_jsonb(OLD))
 OR EXISTS (SELECT 1 FROM access.committed_continuation_entry WHERE route=OLD.route AND continuation_id=OLD.continuation_id)
 OR EXISTS (SELECT 1 FROM access.committed_continuation_completion WHERE route=OLD.route AND continuation_id=OLD.continuation_id)
 OR EXISTS (SELECT 1 FROM access.operator_fence_page WHERE route=OLD.route AND continuation_id=OLD.continuation_id) THEN
  RAISE EXCEPTION 'Continuation erasure requires finished consumers and drained children' USING ERRCODE='23514';
 END IF;
 IF NOT (OLD.allowlist @> '[{"step":"erase-auth-owner"}]'::jsonb) THEN
  INSERT INTO access.governance_delivery AS g(route,transaction_id,continuation_id,consumed)
  VALUES (OLD.route,OLD.barrier_transaction_id,OLD.continuation_id,true)
  ON CONFLICT (route,transaction_id) DO UPDATE SET consumed=true
    WHERE g.continuation_id=excluded.continuation_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Wrong operator delivery' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN OLD;
END;
$$;

CREATE FUNCTION access.guard_native_erasure_replay() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 PERFORM 1 FROM access.committed_continuation c
   WHERE c.route=NEW.route AND c.continuation_id=NEW.continuation_id FOR KEY SHARE;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Native continuation has been erased' USING ERRCODE='23514';
 END IF;
 IF EXISTS (SELECT 1 FROM access.erasure_native_consumed_child d
   WHERE d.route=NEW.route AND d.continuation_id=NEW.continuation_id
   AND d.artifact=CASE TG_TABLE_NAME WHEN 'committed_continuation_entry' THEN 'entry'
     WHEN 'committed_continuation_completion' THEN 'completion' ELSE 'page' END
   AND d.entry_key=CASE WHEN TG_TABLE_NAME='operator_fence_page'
     THEN sha256(convert_to(to_jsonb(NEW)->>'page_key','UTF8'))
     ELSE sha256(convert_to(concat_ws(':',to_jsonb(NEW)->>'step',to_jsonb(NEW)->>'key'),'UTF8')) END) THEN
  RAISE EXCEPTION 'Native continuation child is permanently consumed' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;

CREATE FUNCTION access.guard_realm_erasure_succession() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Realm succession source custody has no consumer closure' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW.route,NEW.resource_id,NEW.account_id,NEW.source_route,NEW.source_version,NEW.source_at,
         NEW.source_ownership_state,NEW.source_orphaned_at,NEW.source_claim_eligible_at)
       IS DISTINCT FROM ROW(OLD.route,OLD.resource_id,OLD.account_id,OLD.source_route,OLD.source_version,OLD.source_at,
         OLD.source_ownership_state,OLD.source_orphaned_at,OLD.source_claim_eligible_at)
     OR (OLD.decision_state IS NOT NULL AND NEW IS DISTINCT FROM OLD) THEN
    RAISE EXCEPTION 'Realm succession source and terminal decision are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$;

CREATE FUNCTION access.guard_realm_membership_transition() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.proof_transaction_id IS NULL AND NEW.proof_transaction_id IS NOT NULL
    AND NEW.outcome IS NOT NULL AND NEW.consumed_transaction_id IS NOT NULL
    AND (to_jsonb(OLD) - 'proof_transaction_id' - 'outcome' - 'consumed_transaction_id') =
        (to_jsonb(NEW) - 'proof_transaction_id' - 'outcome' - 'consumed_transaction_id')
  THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Realm transition provenance and consumption are immutable' USING ERRCODE = '23514';
END; $$;

CREATE FUNCTION access.guard_resource_role_provenance() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE enrolled record;
BEGIN
 IF ROW(NEW.route,NEW.occurrence,NEW.resource_id,NEW.resource_type,NEW.original_creator,NEW.account_id,
        NEW.grant_role,NEW.valid,NEW.side,NEW.grant_transaction,NEW.source_transaction)
    IS DISTINCT FROM
    ROW(OLD.route,OLD.occurrence,OLD.resource_id,OLD.resource_type,OLD.original_creator,OLD.account_id,
        OLD.grant_role,OLD.valid,OLD.side,OLD.grant_transaction,OLD.source_transaction) THEN
   RAISE EXCEPTION 'Native role occurrence metadata is immutable' USING ERRCODE='23514';
 END IF;
 IF NEW.resource_type='semantic.context' AND
    (NEW.context_key IS DISTINCT FROM OLD.context_key OR NEW.delivery IS DISTINCT FROM OLD.delivery) THEN
   IF OLD.delivery<>'pending' OR NEW.delivery='pending' THEN
     RAISE EXCEPTION 'Invalid native Context delivery transition' USING ERRCODE='23514';
   END IF;
   -- Re-run the real, idempotent Source port rather than trusting a supplied result/key.
   -- This also protects direct SQL updates without reading any Source-owned table.
   IF to_regprocedure('semantic.enroll_context_role_provenance(integer,bigint,uuid,uuid,uuid,text,text,text,uuid,uuid)') IS NULL THEN
     RAISE EXCEPTION 'Context historical-party receiver unavailable' USING ERRCODE='23514';
   END IF;
   SELECT * INTO enrolled FROM semantic.enroll_context_role_provenance(
     OLD.route,OLD.occurrence,OLD.resource_id,OLD.original_creator,OLD.account_id,OLD.grant_role,
     OLD.valid::text,OLD.side,OLD.grant_transaction,OLD.source_transaction);
   IF NOT FOUND THEN
     RAISE EXCEPTION 'Context historical-party enrollment unresolved' USING ERRCODE='23514';
   END IF;
   IF NOT coalesce(
     (NEW.delivery='delivered' AND enrolled.state='enrolled' AND enrolled.context_key>0
       AND NEW.context_key=enrolled.context_key)
     OR (NEW.delivery='not-applicable' AND enrolled.state='not-applicable' AND NEW.context_key IS NULL),false) THEN
     RAISE EXCEPTION 'Context delivery requires actual native Source enrollment' USING ERRCODE='23514';
   END IF;
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION access.guard_retired_handle() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.state = 'retired' THEN
    RAISE EXCEPTION 'Retired handles are permanent' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF NEW.state = 'retired' THEN
    IF TG_OP <> 'UPDATE' OR OLD.state <> 'reserved' OR OLD.hold_operation_id IS NOT NULL
      OR NOT EXISTS (SELECT 1 FROM access.erasure e WHERE e.account_id = OLD.account_id
        AND e.route = (get_byte(uuid_send(OLD.account_id),10)*256+get_byte(uuid_send(OLD.account_id),11)))
      OR EXISTS (SELECT 1 FROM access.lifecycle_handle_operation o WHERE o.account_id = OLD.account_id
        AND o.route = (get_byte(uuid_send(OLD.account_id),10)*256+get_byte(uuid_send(OLD.account_id),11))
        AND o.state = 'published') THEN
      RAISE EXCEPTION 'Handle erasure requires a permanent obligation and finished consumer' USING ERRCODE = '23514';
    END IF;
  ELSIF EXISTS (SELECT 1 FROM access.erasure e WHERE e.account_id = NEW.account_id
    AND e.route = (get_byte(uuid_send(NEW.account_id),10)*256+get_byte(uuid_send(NEW.account_id),11))) THEN
    -- The committed deletion's real native redirect consumer may finish. No new
    -- reservation, hold, ownership or revival can cross the permanent barrier.
    IF TG_OP <> 'UPDATE' OR OLD.account_id IS DISTINCT FROM NEW.account_id
      OR OLD.state <> 'active' OR NEW.state <> 'reserved' OR NEW.hold_operation_id IS NOT NULL THEN
      RAISE EXCEPTION 'Erased accounts cannot allocate handles' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TABLE access.resource_grant (
    route integer NOT NULL,
    resource_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    subject_role text DEFAULT ''::text NOT NULL,
    action text NOT NULL,
    valid tstzrange NOT NULL,
    transaction_id uuid NOT NULL,
    subject_kind text DEFAULT 'identity'::text NOT NULL,
    erasure_key bigint NOT NULL,
    CONSTRAINT resource_grant_action_check CHECK ((action ~ '^[a-z][a-z0-9_-]*:[a-z][a-z0-9_-]*$'::text)),
    CONSTRAINT resource_grant_check CHECK ((route = ((get_byte(uuid_send(resource_id), 10) * 256) + get_byte(uuid_send(resource_id), 11)))),
    CONSTRAINT resource_grant_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT resource_grant_subject_check CHECK ((((subject_kind = 'identity'::text) AND (subject_id <> '00000000-0000-0000-0000-000000000000'::uuid)) OR ((subject_kind = 'active_accounts'::text) AND (subject_id = '00000000-0000-0000-0000-000000000000'::uuid) AND (subject_role = ''::text)))),
    CONSTRAINT resource_grant_subject_kind_check CHECK ((subject_kind = ANY (ARRAY['identity'::text, 'active_accounts'::text]))),
    CONSTRAINT resource_grant_subject_role_check CHECK ((subject_role = ANY (ARRAY[''::text, 'owner'::text, 'member'::text]))),
    CONSTRAINT resource_grant_valid_check CHECK (((NOT isempty(valid)) AND (lower_inf(valid) OR lower_inc(valid)) AND (NOT upper_inc(valid)))),
    CONSTRAINT resource_grant_erasure_key_key UNIQUE (erasure_key),
    CONSTRAINT resource_grant_pkey PRIMARY KEY (route, resource_id, subject_kind, subject_id, subject_role, action, valid WITHOUT OVERLAPS)
);

CREATE FUNCTION access.index_current_action_grant(source access.resource_grant) RETURNS void
    LANGUAGE plpgsql
    AS $$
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

CREATE TABLE access.resource_role_grant (
    route integer NOT NULL,
    resource_id uuid NOT NULL,
    subject_kind text DEFAULT 'identity'::text NOT NULL,
    subject_id uuid NOT NULL,
    subject_role text DEFAULT ''::text NOT NULL,
    grant_role text NOT NULL,
    valid tstzrange NOT NULL,
    transaction_id uuid NOT NULL,
    erasure_key bigint NOT NULL,
    CONSTRAINT resource_role_grant_check CHECK ((route = ((get_byte(uuid_send(resource_id), 10) * 256) + get_byte(uuid_send(resource_id), 11)))),
    CONSTRAINT resource_role_grant_check1 CHECK ((((subject_kind = 'identity'::text) AND (subject_id <> '00000000-0000-0000-0000-000000000000'::uuid)) OR ((subject_kind = 'active_accounts'::text) AND (subject_id = '00000000-0000-0000-0000-000000000000'::uuid) AND (subject_role = ''::text)))),
    CONSTRAINT resource_role_grant_grant_role_check CHECK ((grant_role ~ '^[a-z][a-z0-9_.-]*$'::text)),
    CONSTRAINT resource_role_grant_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT resource_role_grant_subject_kind_check CHECK ((subject_kind = ANY (ARRAY['identity'::text, 'active_accounts'::text]))),
    CONSTRAINT resource_role_grant_subject_role_check CHECK ((subject_role = ANY (ARRAY[''::text, 'owner'::text, 'member'::text]))),
    CONSTRAINT resource_role_grant_valid_check CHECK (((NOT isempty(valid)) AND (lower_inf(valid) OR lower_inc(valid)) AND (NOT upper_inc(valid)))),
    CONSTRAINT resource_role_grant_erasure_key_key UNIQUE (erasure_key),
    CONSTRAINT resource_role_grant_pkey PRIMARY KEY (route, resource_id, subject_kind, subject_id, subject_role, grant_role, valid WITHOUT OVERLAPS),
    CONSTRAINT resource_role_grant_route_interval UNIQUE (route, erasure_key)
);

CREATE FUNCTION access.index_current_resource_role(source access.resource_role_grant) RETURNS void
    LANGUAGE sql
    AS $$
  SELECT access.index_current_resource_role(source, true)
$$;

CREATE FUNCTION access.index_current_resource_role(source access.resource_role_grant, replace_existing boolean) RETURNS void
    LANGUAGE sql
    AS $$
 SELECT access.index_current_resource_role(source, replace_existing, false)
$$;

CREATE FUNCTION access.index_current_resource_role(source access.resource_role_grant, replace_existing boolean, defer_future_insert boolean) RETURNS void
    LANGUAGE sql
    AS $$
  SELECT access.index_current_resource_role(source,replace_existing,defer_future_insert,false)
$$;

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

CREATE FUNCTION access.initialize_auth_erasure_partition(p integer) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE source access.auth_erasure_source; item record;
BEGIN
 source:=access.lock_auth_erasure_source(p);
 IF source.initialized THEN RETURN true; END IF;
 FOR item IN SELECT route,account_id FROM access.erasure
   WHERE route BETWEEN p*16 AND p*16+15 AND NOT auth_obligation_indexed
   ORDER BY route,account_id LIMIT 48
 LOOP
  PERFORM access.capture_auth_erasure_obligation(item.route,item.account_id,false);
 END LOOP;
 IF EXISTS(SELECT 1 FROM access.erasure WHERE route BETWEEN p*16 AND p*16+15 AND NOT auth_obligation_indexed) THEN
  RETURN false;
 END IF;
 UPDATE access.auth_erasure_source SET initialized=true WHERE partition_no=p;
 RETURN true;
END; $$;

CREATE FUNCTION access.initialize_membership_inverse() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Accounts born after the writer barrier have no historical memberships.
  NEW.membership_inverse_complete := true;
  RETURN NEW;
END;
$$;

CREATE FUNCTION access.live_copy_account_delete_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM access.lifecycle_coordination WHERE route=OLD.route AND account_id=OLD.account_id AND purpose='live-copy') THEN
  RAISE EXCEPTION 'Unresolved account responsibility' USING ERRCODE='23514'; END IF;
 RETURN OLD;
END; $$;

CREATE FUNCTION access.live_copy_coordination_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.purpose='live-copy' AND (NEW.related_account_id<>NEW.account_id OR NOT EXISTS(
    SELECT 1 FROM access.live_copy_hold h WHERE (h.route,h.account_id,h.reservation_id)=(NEW.route,NEW.account_id,NEW.reservation_id)
      AND h.source_transaction_id=NEW.transaction_id AND h.result_id IS NULL)) THEN
   RAISE EXCEPTION 'Live copy coordination requires native original hold' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.purpose='live-copy' AND NOT EXISTS(SELECT 1 FROM access.live_copy_hold h
   WHERE (h.route,h.account_id,h.reservation_id)=(OLD.route,OLD.account_id,OLD.reservation_id)
   AND h.result_id IS NOT NULL) THEN
  RAISE EXCEPTION 'Live copy coordination requires exact terminal consumption' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.purpose='live-copy' OR NEW.purpose='live-copy' THEN
   RAISE EXCEPTION 'Live copy coordination identity is immutable' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 RETURN OLD;
END; $$;

CREATE FUNCTION access.live_copy_gate_commit() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM access.live_copy_gate WHERE route=NEW.route AND source_domain=NEW.source_domain
    AND transition_id=NEW.transition_id AND outcome='applying') THEN
  RAISE EXCEPTION 'Live copy effect and terminal result must commit together' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END; $$;

CREATE FUNCTION access.live_copy_partition_activation_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NEW.write_state='active' AND (TG_OP='INSERT' OR
    (NEW.node,NEW.epoch,NEW.write_state) IS DISTINCT FROM (OLD.node,OLD.epoch,OLD.write_state))
  AND NOT EXISTS(SELECT 1 FROM access.live_copy_domain d
   WHERE d.partition_no=NEW.partition_no AND d.state='active' AND (d.node,d.epoch)=(NEW.node,NEW.epoch)) THEN
  RAISE EXCEPTION 'Live copy domain requires native lineage reconciliation before activation' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND NEW.position<OLD.position THEN
  RAISE EXCEPTION 'Live copy committed tail cannot move backwards online' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;

CREATE TABLE access.auth_erasure_source (
    partition_no integer NOT NULL,
    generation uuid DEFAULT gen_random_uuid() NOT NULL,
    source_epoch integer NOT NULL,
    source_owner text NOT NULL,
    head bigint DEFAULT 0 NOT NULL,
    initialized boolean DEFAULT false NOT NULL,
    CONSTRAINT auth_erasure_source_head_check CHECK ((head >= 0)),
    CONSTRAINT auth_erasure_source_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT auth_erasure_source_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT auth_erasure_source_pkey PRIMARY KEY (partition_no)
);

CREATE FUNCTION access.lock_auth_erasure_source(p integer, require_lineage boolean DEFAULT true) RETURNS access.auth_erasure_source
    LANGUAGE plpgsql
    AS $$
DECLARE home core.partition; source access.auth_erasure_source;
BEGIN
 SELECT * INTO home FROM core.partition WHERE partition_no=p AND p BETWEEN 0 AND 4095 FOR UPDATE;
 IF NOT FOUND OR home.write_state<>'active' THEN
  RAISE EXCEPTION 'Auth erasure source home unavailable' USING ERRCODE='40001';
 END IF;
 INSERT INTO access.auth_erasure_source(partition_no,source_epoch,source_owner)
 VALUES(p,home.epoch,home.node) ON CONFLICT DO NOTHING;
 SELECT * INTO source FROM access.auth_erasure_source WHERE partition_no=p FOR UPDATE;
 IF require_lineage AND (source.source_epoch<>home.epoch OR source.source_owner<>home.node) THEN
  RAISE EXCEPTION 'Auth erasure source lineage recovery required' USING ERRCODE='40001';
 END IF;
 RETURN source;
END; $$;

CREATE FUNCTION access.lock_current_auth_receiving_closure(r integer, a uuid, v integer, t timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
DECLARE s access.auth_erasure_source; b access.auth_receiving_control; result jsonb; native_receipt uuid;
BEGIN
 SELECT source.* INTO s FROM core.partition p JOIN access.auth_erasure_source source USING(partition_no)
 WHERE p.partition_no=r/16 AND p.write_state='active' AND source.initialized
 AND octet_length(source.source_owner)<=256
 AND p.epoch=source.source_epoch AND p.node=source.source_owner FOR SHARE OF p,source;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO b FROM access.auth_receiving_control WHERE partition_no=r/16 AND state='active'
 AND source_generation=s.generation AND source_epoch=s.source_epoch AND source_owner=s.source_owner
 AND (requested_restore IS NULL OR requested_restore=restore_generation) FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT original.receipt_id INTO native_receipt FROM access.account account JOIN access.erasure e USING(route,account_id)
 JOIN access.auth_erasure_obligation original USING(route,account_id)
 WHERE account.route=r AND account.account_id=a AND account.state='deleted' AND account.authn_fenced
 AND original.minimum_authn_epoch IS NOT NULL AND account.minimum_authn_epoch>=original.minimum_authn_epoch
 AND e.version=v AND e.at=t AND original.version=v AND original.at=t FOR SHARE OF account,e,original;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT jsonb_build_object('barrier',jsonb_build_object('accountId',a,'version',v,'at',t::text),'binding',jsonb_build_object(
   'partition',b.partition_no,'sourceGeneration',b.source_generation,'sourceEpoch',b.source_epoch,
   'sourceOwner',b.source_owner,'controlRevision',b.revision::text,'databaseIdentity',b.database_identity,
   'receivingIncarnation',b.receiving_incarnation,'restoreGeneration',b.restore_generation,
   'ownerInstallation',b.owner_installation,'writerFence',b.writer_fence),
   'nativeObligationId',c.native_obligation_id::text,'closureReceiptId',c.closure_receipt_id,
   'continuationId',c.continuation_id,'sourceReceiptId',c.source_receipt_id) INTO result
 FROM access.auth_receiving_obligation o JOIN access.auth_receiving_closure c USING(route,account_id)
 JOIN access.auth_history_proof h ON h.route=c.route AND h.account_id=c.account_id
 AND h.phase='native-consumed' AND h.version=c.version AND h.at=c.at
 AND h.continuation_id=c.continuation_id AND h.receipt_id=c.source_receipt_id
 WHERE o.route=r AND o.account_id=a AND o.partition_no=r/16 AND o.version=v AND o.at=t
 AND c.source_receipt_id=native_receipt
 AND c.version=v AND c.at=t AND c.control_revision=b.revision AND o.custody_revision=b.revision
 AND c.physical_closure=o.physical_closure AND c.receiving_closure=o.receiving_closure
 FOR SHARE OF o,c,h;
 IF octet_length(result::text)>1024 THEN RETURN NULL; END IF;
 RETURN result;
END $$;

CREATE FUNCTION access.lock_initial_subject_ballot_role(resource_id uuid) RETURNS void
    LANGUAGE sql
    AS $$
  SELECT pg_advisory_xact_lock(hashtextextended('semantic.subject.classification_ballot_standing/'||resource_id::text,0));
$$;

CREATE TABLE access.resource_role_provenance (
    route integer NOT NULL,
    occurrence bigint NOT NULL,
    resource_id uuid NOT NULL,
    resource_type text NOT NULL,
    original_creator uuid NOT NULL,
    account_id uuid NOT NULL,
    grant_role text NOT NULL,
    valid tstzrange,
    side text NOT NULL,
    grant_transaction uuid,
    source_transaction uuid NOT NULL,
    context_key bigint,
    delivery text DEFAULT 'pending'::text NOT NULL,
    CONSTRAINT resource_role_provenance_delivery_check CHECK ((delivery = ANY (ARRAY['pending'::text, 'delivered'::text, 'not-applicable'::text]))),
    CONSTRAINT resource_role_provenance_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT resource_role_provenance_side_check CHECK ((side = ANY (ARRAY['creator'::text, 'new'::text, 'former'::text]))),
    CONSTRAINT resource_role_provenance_pkey PRIMARY KEY (route, occurrence)
);

CREATE FUNCTION access.lock_resource_role_provenance(p_route integer, p_occurrence bigint) RETURNS SETOF access.resource_role_provenance
    LANGUAGE plpgsql
    AS $$
DECLARE source access.resource_role_provenance;
BEGIN
 IF p_route IS NULL OR p_route NOT BETWEEN 0 AND 65535 OR p_occurrence IS NULL OR p_occurrence<=0 THEN
   RAISE EXCEPTION 'Invalid native role occurrence key' USING ERRCODE='22023';
 END IF;
 PERFORM 1 FROM core.partition WHERE partition_no=p_route/16 AND write_state='active' FOR NO KEY UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Native Context home unavailable' USING ERRCODE='40001'; END IF;
 SELECT * INTO source FROM access.resource_role_provenance
   WHERE route=p_route AND occurrence=p_occurrence FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 IF source.route<>(get_byte(uuid_send(source.resource_id),10)*256+get_byte(uuid_send(source.resource_id),11))
    OR source.source_transaction='00000000-0000-0000-0000-000000000000'::uuid
    OR (source.side='creator' AND (source.account_id<>source.original_creator OR source.grant_role<>''
        OR source.grant_transaction IS NOT NULL OR source.valid IS NOT NULL))
    OR (source.side IN ('new','former') AND (source.grant_transaction IS NULL OR source.valid IS NULL)) THEN
   RAISE EXCEPTION 'Invalid native role occurrence provenance' USING ERRCODE='23514';
 END IF;
 RETURN NEXT source;
END; $$;

CREATE FUNCTION access.native_erasure_delete_ready(store text, value jsonb) RETURNS boolean
    LANGUAGE plpgsql STABLE
    AS $$
DECLARE erased uuid; root access.committed_continuation;
BEGIN
 SELECT p.account_id INTO erased FROM access.erasure_native_progress p JOIN access.erasure e USING(route,account_id)
 WHERE p.progress_id::text=current_setting('rezics.erasure_progress',true);
 IF erased IS NULL OR value->>'erasure_row_id' IS DISTINCT FROM current_setting('rezics.erasure_row',true) THEN RETURN false; END IF;
 IF store='membership_inverse_terminal' THEN
  RETURN (erased=(value->>'account_id')::uuid OR erased=(value->>'group_id')::uuid)
   AND NOT EXISTS (SELECT 1 FROM access.membership_inverse m WHERE m.route=(value->>'route')::int
     AND m.account_id=(value->>'account_id')::uuid AND m.kind=value->>'kind' AND m.group_id=(value->>'group_id')::uuid
     AND m.reservation_id=(value->>'reservation_id')::uuid)
   AND NOT EXISTS (SELECT 1 FROM access.lifecycle_coordination c WHERE c.route=(value->>'route')::int
     AND c.account_id=(value->>'account_id')::uuid AND c.reservation_id=(value->>'reservation_id')::uuid);
 ELSIF store='lifecycle_membership_slot' THEN
  RETURN (value->>'terminal')::boolean AND (erased=(value->>'organization_id')::uuid OR erased=(value->>'member_account_id')::uuid);
 ELSIF store IN ('committed_continuation_entry','committed_continuation_completion','committed_continuation','operator_fence_page') THEN
  IF NOT EXISTS (SELECT 1 FROM access.erasure_continuation_role r WHERE r.route=(value->>'route')::int
    AND r.row_id=(value->>'erasure_row_id')::uuid AND r.account_id=erased
    AND r.artifact=CASE store WHEN 'committed_continuation' THEN 'root' WHEN 'committed_continuation_entry' THEN 'entry'
      WHEN 'committed_continuation_completion' THEN 'completion' ELSE 'page' END) THEN RETURN false; END IF;
  SELECT * INTO root FROM access.committed_continuation WHERE route=(value->>'route')::int
    AND continuation_id=(value->>'continuation_id')::uuid;
  IF NOT (root.allowlist @> '[{"step":"erase-auth-owner"}]'::jsonb) THEN
    RETURN root.account_id=erased AND access.reinstated_consumer_ready(
      root.route,root.account_id,root.barrier_receipt_id,root.continuation_id);
  END IF;
  RETURN root.allowlist @> '[{"step":"erase-auth-owner"}]'::jsonb
    AND EXISTS (SELECT 1 FROM access.auth_history_proof p JOIN access.erasure e USING(route,account_id)
      WHERE p.route=root.route AND p.account_id=root.account_id AND p.phase='native-consumed'
        AND p.continuation_id=root.continuation_id AND p.receipt_id=root.barrier_receipt_id AND p.version=e.version AND p.at=e.at)
    AND NOT EXISTS (SELECT 1 FROM access.lifecycle_handle_operation h
      WHERE h.route=root.route AND h.account_id=root.account_id AND h.state='published');
 END IF;
 RETURN false;
END;
$$;

CREATE TABLE access.account (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    kind text NOT NULL,
    handle text COLLATE pg_catalog."C",
    display_name text,
    avatar_url text,
    biography text,
    state text DEFAULT 'pending'::text NOT NULL,
    operator_account_id uuid,
    controller_id uuid,
    birth_date date,
    content_preferences jsonb DEFAULT '{}'::jsonb NOT NULL,
    suspension_reason text,
    minimum_authn_epoch bigint DEFAULT 1 NOT NULL,
    transaction_id uuid NOT NULL,
    registration_id uuid,
    registration_expires_at timestamp with time zone,
    authn_fenced boolean DEFAULT false NOT NULL,
    fence_receipt_id uuid,
    operator_relation_version bigint DEFAULT 0 NOT NULL,
    operator_reservation_id uuid,
    membership_inverse_complete boolean DEFAULT false NOT NULL,
    handle_operation_id text,
    created_at timestamp with time zone DEFAULT statement_timestamp(),
    rate_tier text DEFAULT 'ordinary'::text NOT NULL,
    links jsonb DEFAULT '[]'::jsonb NOT NULL,
    avatar uuid,
    public_views jsonb DEFAULT '{"posts": true, "realms": false, "reviews": true, "collections": true}'::jsonb NOT NULL,
    speakers_listed boolean DEFAULT false NOT NULL,
    agent_verified boolean DEFAULT false NOT NULL,
    agent_subject_id uuid,
    agent_verification_receipt_id uuid,
    pending_agent_subject_id uuid,
    pending_agent_receipt_id uuid,
    public_changed_at timestamp with time zone DEFAULT statement_timestamp(),
    handle_change_times timestamp with time zone[] DEFAULT '{}'::timestamp with time zone[] NOT NULL,
    membership_time timestamp with time zone,
    discovery_revision bigint DEFAULT 0 NOT NULL,
    discovery_registration_parent bigint,
    discovery_registration_writes integer,
    main_source_position bigint,
    main_source_slot integer,
    main_automated boolean DEFAULT false NOT NULL,
    CONSTRAINT account_agent_verification_check CHECK ((((pending_agent_subject_id IS NULL) = (pending_agent_receipt_id IS NULL)) AND ((agent_verified AND (agent_subject_id IS NOT NULL) AND (agent_verification_receipt_id IS NOT NULL) AND (pending_agent_subject_id IS NULL)) OR ((NOT agent_verified) AND (agent_subject_id IS NULL) AND (agent_verification_receipt_id IS NULL))))),
    CONSTRAINT account_avatar_route_check CHECK (((avatar IS NULL) OR (route = ((get_byte(uuid_send(avatar), 10) * 256) + get_byte(uuid_send(avatar), 11))))),
    CONSTRAINT account_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT account_check1 CHECK (((operator_account_id IS NULL) OR ((kind = 'actor'::text) AND (operator_account_id <> account_id)))),
    CONSTRAINT account_content_preferences_check CHECK ((jsonb_typeof(content_preferences) = 'object'::text)),
    CONSTRAINT account_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT account_handle_change_times_check CHECK ((cardinality(handle_change_times) <= 5)),
    CONSTRAINT account_handle_check CHECK ((handle ~ '^[a-z0-9][a-z0-9_-]{0,63}$'::text)),
    CONSTRAINT account_kind_check CHECK ((kind = ANY (ARRAY['actor'::text, 'organization'::text]))),
    CONSTRAINT account_links_check CHECK (((jsonb_typeof(links) = 'array'::text) AND (jsonb_array_length(links) <= 5))),
    CONSTRAINT account_live_timestamps CHECK (((state = 'deleted'::text) OR ((created_at IS NOT NULL) AND (public_changed_at IS NOT NULL)))),
    CONSTRAINT account_main_source CHECK ((((main_source_position IS NULL) AND (main_source_slot IS NULL) AND (NOT main_automated)) OR ((main_source_position IS NOT NULL) AND (main_source_position > 0) AND (main_source_slot IS NOT NULL) AND (main_source_slot >= 0) AND (main_source_slot < 32) AND ((NOT main_automated) OR (kind = 'actor'::text))))),
    CONSTRAINT account_membership_time_check CHECK (isfinite(membership_time)),
    CONSTRAINT account_minimum_authn_epoch_check CHECK ((minimum_authn_epoch > 0)),
    CONSTRAINT account_operator_relation_version_check CHECK ((operator_relation_version >= 0)),
    CONSTRAINT account_public_views_check CHECK (((jsonb_typeof(public_views) = 'object'::text) AND (public_views ?& ARRAY['posts'::text, 'reviews'::text, 'collections'::text, 'realms'::text]) AND ((public_views - ARRAY['posts'::text, 'reviews'::text, 'collections'::text, 'realms'::text]) = '{}'::jsonb) AND (jsonb_typeof((public_views -> 'posts'::text)) = 'boolean'::text) AND (jsonb_typeof((public_views -> 'reviews'::text)) = 'boolean'::text) AND (jsonb_typeof((public_views -> 'collections'::text)) = 'boolean'::text) AND (jsonb_typeof((public_views -> 'realms'::text)) = 'boolean'::text))),
    CONSTRAINT account_rate_tier_check CHECK ((rate_tier = ANY (ARRAY['ordinary'::text, 'trusted'::text, 'service'::text]))),
    CONSTRAINT account_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT account_service_tier_actor CHECK (((rate_tier <> 'service'::text) OR (kind = 'actor'::text))),
    CONSTRAINT account_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'active'::text, 'suspended'::text, 'deleted'::text]))),
    CONSTRAINT account_pkey PRIMARY KEY (route, account_id)
);

CREATE FUNCTION access.native_terminal_account_ready(value access.account) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
 SELECT value.state='deleted' AND value.authn_fenced
  AND value.account_id::text=current_setting('rezics.erasure_terminal',true)
  AND EXISTS (SELECT 1 FROM access.erasure e WHERE e.route=value.route AND e.account_id=value.account_id)
  AND EXISTS (SELECT 1 FROM access.erasure_native_progress p WHERE p.route=value.route AND p.account_id=value.account_id
    AND p.progress_id::text=current_setting('rezics.erasure_progress',true)
    -- The account retry can run only after the enrolled inventory and all other retries.
    AND p.phase=p.phase_count
    AND NOT EXISTS (SELECT 1 FROM access.erasure_native_blocked b
                    WHERE b.progress_id=p.progress_id AND b.phase<>p.account_phase));
$$;

CREATE FUNCTION access.operator_fence_page_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='DELETE' AND access.native_erasure_delete_ready(TG_TABLE_NAME,to_jsonb(OLD)) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Operator fence pages are immutable';
END;
$$;

CREATE FUNCTION access.preserve_live_copy_domain() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 RAISE EXCEPTION 'Live copy domains require controlled native migration' USING ERRCODE='23514';
END; $$;

CREATE FUNCTION access.preserve_live_copy_seal() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND NOT OLD.sealed AND NEW.sealed
   AND (NEW.partition_no,NEW.account_id)=(OLD.partition_no,OLD.account_id) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Live copy account seal is permanent' USING ERRCODE='23514';
END; $$;

CREATE FUNCTION access.project_action_grant(source access.resource_grant, p_at timestamp with time zone) RETURNS void
    LANGUAGE sql
    AS $$
  INSERT INTO access.current_action_grant_key
  SELECT source.subject_kind,source.subject_id,source.subject_role,source.action,
    source.route,source.resource_id,source.erasure_key
  WHERE source.valid @> p_at;
$$;

CREATE FUNCTION access.record_native_continuation_roles() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  root access.committed_continuation;
  artifact text;
  actor uuid;
BEGIN
  artifact := CASE TG_TABLE_NAME WHEN 'committed_continuation' THEN 'root'
    WHEN 'committed_continuation_entry' THEN 'entry'
    WHEN 'committed_continuation_completion' THEN 'completion' ELSE 'page' END;
  SELECT * INTO STRICT root FROM access.committed_continuation
    WHERE route=NEW.route AND continuation_id=NEW.continuation_id;
  INSERT INTO access.erasure_continuation_role(route,account_id,artifact,row_id)
    SELECT NEW.route,id,artifact,NEW.erasure_row_id FROM unnest(ARRAY[root.account_id,root.prior_operator_account_id]) id
    WHERE id IS NOT NULL ON CONFLICT DO NOTHING;
  IF artifact IN ('entry','completion') THEN
    actor := access.erasure_entry_account(NEW.step,NEW.target);
    IF actor IS NOT NULL THEN
      INSERT INTO access.erasure_continuation_role VALUES(NEW.route,actor,artifact,NEW.erasure_row_id) ON CONFLICT DO NOTHING;
    END IF;
  ELSE
    FOR actor IN SELECT access.erasure_entry_account(a->>'step',a->>'target')
      FROM jsonb_array_elements(NEW.allowlist) a LOOP
      IF actor IS NOT NULL THEN
        INSERT INTO access.erasure_continuation_role VALUES(NEW.route,actor,artifact,NEW.erasure_row_id) ON CONFLICT DO NOTHING;
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION access.record_public_account_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='UPDATE' AND access.native_terminal_account_ready(OLD) THEN
    NEW.public_changed_at := NULL;
  ELSIF TG_OP = 'INSERT' THEN
    NEW.public_changed_at := NEW.created_at;
  ELSIF ROW(NEW.account_id, NEW.kind, NEW.state, NEW.authn_fenced, NEW.avatar, NEW.public_views,
            NEW.speakers_listed, NEW.handle, NEW.display_name, NEW.avatar_url, NEW.biography,
            NEW.links, NEW.operator_account_id, NEW.main_automated, NEW.agent_verified, NEW.agent_subject_id)
        IS DISTINCT FROM
        ROW(OLD.account_id, OLD.kind, OLD.state, OLD.authn_fenced, OLD.avatar, OLD.public_views,
            OLD.speakers_listed, OLD.handle, OLD.display_name, OLD.avatar_url, OLD.biography,
            OLD.links, OLD.operator_account_id, OLD.main_automated, OLD.agent_verified, OLD.agent_subject_id) THEN
    NEW.public_changed_at := statement_timestamp();
  ELSE
    NEW.public_changed_at := OLD.public_changed_at;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION access.record_rating_controller() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  at timestamptz;
BEGIN
  IF TG_OP = 'INSERT' THEN
    at := '-infinity';
  ELSIF NEW.operator_account_id IS NOT DISTINCT FROM OLD.operator_account_id THEN
    RETURN NEW;
  ELSE
    -- Native relation and deletion commands supply their authoritative T.
    -- Direct relation removal uses the database transaction time.
    at := COALESCE(NULLIF(current_setting('rezics.operator_at', true), '')::timestamptz,
                   transaction_timestamp());
  END IF;
  INSERT INTO access.rating_counter_controller (route, account_id, effective_at, controller_id)
  VALUES (NEW.route, NEW.account_id, at, COALESCE(NEW.operator_account_id, NEW.account_id))
  ON CONFLICT (route, account_id, effective_at) DO UPDATE SET controller_id = EXCLUDED.controller_id;
  RETURN NEW;
END;
$$;

CREATE FUNCTION access.record_resource_denial_version() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE old_route integer; new_route integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    old_route := get_byte(uuid_send(OLD.subject_id),10)*256+get_byte(uuid_send(OLD.subject_id),11);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_route := get_byte(uuid_send(NEW.subject_id),10)*256+get_byte(uuid_send(NEW.subject_id),11);
  END IF;
  INSERT INTO access.resource_denial_version(route,version)
  SELECT DISTINCT route,1 FROM unnest(ARRAY[old_route,new_route]) AS bucket(route)
  WHERE route IS NOT NULL ORDER BY route
  ON CONFLICT (route) DO UPDATE SET version=resource_denial_version.version+1;
  RETURN NULL;
END; $$;

CREATE FUNCTION access.registration_retirement_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Registration retirement is permanent' USING ERRCODE = '23514';
END $$;

CREATE FUNCTION access.replace_resource_denial_source() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE access.resource_denial_source SET epoch=gen_random_uuid() WHERE singleton;
  DELETE FROM access.resource_denial_version;
  RETURN NULL;
END; $$;

CREATE FUNCTION access.reset_current_action_grants() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE access.current_action_grant_install
  SET epoch=gen_random_uuid(),cut=0,after_key=0,installed_at=clock_timestamp(),complete=true
  WHERE singleton;
  DELETE FROM access.current_action_grant_frontier;
  RETURN NULL;
END; $$;

CREATE FUNCTION access.reset_current_resource_role_subjects() RETURNS trigger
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

CREATE FUNCTION access.stamp_discovery_population() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.last_discovery_transaction := pg_current_xact_id();
  RETURN NEW;
END
$$;

CREATE FUNCTION access.touch_current_resource_role_subject(p_subject uuid, p_at timestamp with time zone) RETURNS void
    LANGUAGE sql
    AS $$
  INSERT INTO access.current_resource_role_subject_frontier(subject_route,version,processed_at)
  SELECT get_byte(uuid_send(p_subject),10)*256+get_byte(uuid_send(p_subject),11),
    1,greatest(i.initialized_at,p_at)
  FROM access.current_resource_role_subject_install i WHERE i.singleton
  ON CONFLICT (subject_route) DO UPDATE SET
    version=current_resource_role_subject_frontier.version+1,
    processed_at=greatest(current_resource_role_subject_frontier.processed_at,EXCLUDED.processed_at);
$$;

CREATE FUNCTION access.track_discovery_home() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='TRUNCATE' THEN
    INSERT INTO access.discovery_missing_home SELECT generate_series(0,4095) ON CONFLICT DO NOTHING;
  ELSE
    IF TG_OP IN ('DELETE','UPDATE') THEN
      INSERT INTO access.discovery_missing_home VALUES (OLD.partition_no) ON CONFLICT DO NOTHING;
    END IF;
    IF TG_OP IN ('INSERT','UPDATE') THEN
      DELETE FROM access.discovery_missing_home WHERE partition_no=NEW.partition_no;
    END IF;
  END IF;
  RETURN NULL;
END
$$;

CREATE FUNCTION access.try_deliver_resource_role_provenance(p_route integer, p_occurrence bigint) RETURNS text
    LANGUAGE plpgsql
    AS $$
DECLARE source access.resource_role_provenance; enrolled record;
BEGIN
 SELECT * INTO source FROM access.lock_resource_role_provenance(p_route,p_occurrence);
 IF NOT FOUND THEN RETURN 'missing'; END IF;
 IF source.delivery<>'pending' THEN RETURN source.delivery; END IF;
 IF source.resource_type='semantic.context' THEN
   IF to_regprocedure('semantic.enroll_context_role_provenance(integer,bigint,uuid,uuid,uuid,text,text,text,uuid,uuid)') IS NULL THEN
     RETURN 'receiver-unavailable';
   END IF;
   -- At the original deferred trigger the executor has already written its genuine
   -- editorial basis. No setting or made-up Source commit substitutes for that basis.
   SELECT * INTO enrolled FROM semantic.enroll_context_role_provenance(
     source.route,source.occurrence,source.resource_id,source.original_creator,source.account_id,source.grant_role,
     source.valid::text,source.side,source.grant_transaction,source.source_transaction);
   IF NOT FOUND THEN RETURN 'pending'; END IF;
   IF enrolled.state='pending' THEN RETURN 'pending'; END IF;
   IF enrolled.state='enrolled' AND enrolled.context_key>0 THEN
     UPDATE access.resource_role_provenance SET delivery='delivered',context_key=enrolled.context_key
       WHERE route=source.route AND occurrence=source.occurrence AND delivery='pending';
     RETURN 'delivered';
   ELSIF enrolled.state='not-applicable' THEN
     UPDATE access.resource_role_provenance SET delivery='not-applicable',context_key=NULL
       WHERE route=source.route AND occurrence=source.occurrence AND delivery='pending';
     RETURN 'not-applicable';
   END IF;
   RAISE EXCEPTION 'Invalid native Context enrollment result' USING ERRCODE='23514';
 END IF;
 UPDATE access.resource_role_provenance SET delivery='not-applicable'
   WHERE route=source.route AND occurrence=source.occurrence AND delivery='pending';
 RETURN 'not-applicable';
END; $$;

CREATE FUNCTION access.validate_agent_identity_intent() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.minimized OR NEW.requested_by IS NULL OR
       (NOT EXISTS (SELECT 1 FROM core.receipt r
          WHERE r.partition_no=NEW.source_partition AND r.principal_kind='account'
            AND r.principal_id=NEW.requested_by AND r.command_kind=NEW.native_command_kind
            AND r.idempotency_key=NEW.native_receipt_key
            AND r.transaction_id=NEW.source_transaction_id AND r.epoch=NEW.source_epoch
            AND r.position=NEW.source_position AND r.xmin=pg_current_xact_id()::xid)
        AND NOT access.agent_identity_recovery_valid(NEW)) THEN
        RAISE EXCEPTION 'Account identity intent lacks original same-command native receipt or verified native recovery' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION access.validate_agent_identity_recovery() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE i access.agent_identity_intent;
BEGIN
    SELECT * INTO i FROM access.agent_identity_intent
      WHERE (route,account_id,direction,receipt_id)=(NEW.route,NEW.account_id,NEW.direction,NEW.receipt_id);
    IF NOT access.agent_identity_recovery_valid(i) THEN
        RAISE EXCEPTION 'Account identity recovery lacks genuine original and actual recovery custody' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION access.validate_identity_technical_source() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NEW.receiving_transaction_id::text IS DISTINCT FROM current_setting('access.identity_technical_transaction',true)
  OR NOT EXISTS(SELECT 1 FROM core.outbox o JOIN core.partition p USING(partition_no)
    WHERE o.partition_no=NEW.source_partition AND o.epoch=NEW.receiving_epoch
      AND o.position=NEW.receiving_position AND o.event_seq=0
      AND o.xmin=pg_current_xact_id()::xid
      AND p.epoch=o.epoch AND p.position=o.position AND p.write_state='active')
  OR NOT EXISTS(SELECT 1 FROM access.agent_identity_technical_role r
    WHERE (r.route,r.account_id,r.direction,r.receipt_id)=
      (NEW.route,NEW.account_id,NEW.direction,NEW.receipt_id)
      AND r.role_account_id=NEW.account_id AND r.roles=32) THEN
  RAISE EXCEPTION 'Accounts technical custody lacks same-command native receiving fence/inventory' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION access.workflow_approval_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF OLD.operation->>'kind' = 'credential' AND OLD.consumed_at IS NULL AND OLD.consumed_transaction_id IS NULL
    AND NEW.consumed_at IS NOT NULL AND NEW.consumed_transaction_id IS NOT NULL
    AND NEW.consumed_at >= OLD.created_at AND NEW.consumed_at < OLD.expires_at
    AND (to_jsonb(OLD) - 'consumed_at' - 'consumed_transaction_id') = (to_jsonb(NEW) - 'consumed_at' - 'consumed_transaction_id')
  THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Workflow approvals are immutable';
END;
$$;

CREATE TABLE access.account_discovery_claim_cursor (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    claim_partition integer NOT NULL,
    revision bigint NOT NULL,
    CONSTRAINT account_discovery_claim_cursor_claim_partition_check CHECK ((claim_partition BETWEEN 0 AND 4095)),
    CONSTRAINT account_discovery_claim_cursor_revision_check CHECK ((revision > 0)),
    CONSTRAINT account_discovery_claim_cursor_pkey PRIMARY KEY (route, account_id, claim_partition)
);

CREATE TABLE access.account_discovery_claim_intent (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    revision bigint NOT NULL,
    CONSTRAINT account_discovery_claim_intent_revision_check CHECK ((revision > 0)),
    CONSTRAINT account_discovery_claim_intent_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT account_discovery_claim_intent_pkey PRIMARY KEY (route, account_id)
);

CREATE TABLE access.account_discovery_intent (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    revision bigint NOT NULL,
    CONSTRAINT account_discovery_intent_revision_check CHECK ((revision > 0)),
    CONSTRAINT account_discovery_intent_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT account_discovery_intent_pkey PRIMARY KEY (route, account_id)
);

CREATE TABLE access.account_discovery_population (
    partition_no integer NOT NULL,
    population bigint NOT NULL,
    revision bigint NOT NULL,
    claim_revision bigint NOT NULL,
    last_discovery_transaction xid8,
    CONSTRAINT account_discovery_population_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT account_discovery_population_population_check CHECK ((population >= 0)),
    CONSTRAINT account_discovery_population_pkey PRIMARY KEY (partition_no)
);

CREATE SEQUENCE access.account_discovery_revision
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE access.account_preferences (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    spoiler_level integer NOT NULL,
    suitability text NOT NULL,
    version integer NOT NULL,
    shelf jsonb DEFAULT '{}'::jsonb NOT NULL,
    notifications jsonb DEFAULT '{}'::jsonb NOT NULL,
    editor jsonb DEFAULT '{}'::jsonb NOT NULL,
    sidebar jsonb,
    presence jsonb,
    presence_version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT account_preferences_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT account_preferences_editor_check CHECK (((jsonb_typeof(editor) = 'object'::text) AND (octet_length((editor)::text) <= 16384))),
    CONSTRAINT account_preferences_notifications_check CHECK (((jsonb_typeof(notifications) = 'object'::text) AND (octet_length((notifications)::text) <= 2048))),
    CONSTRAINT account_preferences_presence_check CHECK ((((presence_version = 0) AND (presence IS NULL)) OR ((presence_version > 0) AND (presence IS NOT NULL) AND (jsonb_typeof(presence) = 'object'::text) AND (octet_length((presence)::text) <= 4096)))),
    CONSTRAINT account_preferences_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT account_preferences_shelf_check CHECK (((jsonb_typeof(shelf) = 'object'::text) AND (octet_length((shelf)::text) <= 16384))),
    CONSTRAINT account_preferences_sidebar_check CHECK (((jsonb_typeof(sidebar) = 'object'::text) AND (octet_length((sidebar)::text) <= 65536))),
    CONSTRAINT account_preferences_spoiler_level_check CHECK ((spoiler_level BETWEEN 0 AND 2)),
    CONSTRAINT account_preferences_suitability_check CHECK ((suitability = ANY (ARRAY['blur'::text, 'show'::text]))),
    CONSTRAINT account_preferences_version_check CHECK (((version > 0) OR ((version = 0) AND (presence_version > 0)))),
    CONSTRAINT account_preferences_pkey PRIMARY KEY (route, account_id)
);

CREATE TABLE access.agent_identity_technical_role (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    direction text NOT NULL,
    receipt_id uuid NOT NULL,
    role_account_id uuid NOT NULL,
    roles integer NOT NULL,
    CONSTRAINT agent_identity_technical_role_roles_check CHECK ((roles BETWEEN 1 AND 262143)),
    CONSTRAINT identity_technical_retained_subject CHECK (((role_account_id = account_id) AND (roles = 32))),
    CONSTRAINT agent_identity_technical_role_pkey PRIMARY KEY (route, account_id, direction, receipt_id, role_account_id)
);

CREATE TABLE access.agent_identity_technical_source (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    direction text NOT NULL,
    receipt_id uuid NOT NULL,
    intent jsonb NOT NULL,
    source_digest text NOT NULL,
    source_partition integer NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    source_transaction_id uuid NOT NULL,
    accepted_job_id uuid NOT NULL,
    accepted_job_epoch bigint NOT NULL,
    binding_generation bigint NOT NULL,
    binding_transaction_id uuid NOT NULL,
    workflow_id text NOT NULL,
    receiving_transaction_id uuid CONSTRAINT agent_identity_technical_sour_receiving_transaction_id_not_null NOT NULL,
    receiving_epoch integer NOT NULL,
    domain_generation bigint NOT NULL,
    receiving_position bigint NOT NULL,
    CONSTRAINT agent_identity_technical_source_accepted_job_epoch_check CHECK ((accepted_job_epoch > 0)),
    CONSTRAINT agent_identity_technical_source_binding_generation_check CHECK ((binding_generation > 0)),
    CONSTRAINT agent_identity_technical_source_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT agent_identity_technical_source_check1 CHECK ((source_partition = (route / 16))),
    CONSTRAINT agent_identity_technical_source_check2 CHECK ((receiving_transaction_id <> source_transaction_id)),
    CONSTRAINT agent_identity_technical_source_check3 CHECK ((((direction = 'account-agent.verify'::text) AND ((intent ->> 'kind'::text) = 'merge'::text) AND (intent ?& ARRAY['kind'::text, 'redirected'::text, 'survivor'::text, 'release'::text]) AND ((intent - ARRAY['kind'::text, 'redirected'::text, 'survivor'::text, 'release'::text]) = '{}'::jsonb)) OR ((direction = 'account-agent.unverify'::text) AND ((intent ->> 'kind'::text) = 'unmerge'::text) AND (intent ?& ARRAY['kind'::text, 'original'::text, 'undoJob'::text, 'verificationReceipt'::text, 'release'::text]) AND ((intent - ARRAY['kind'::text, 'original'::text, 'undoJob'::text, 'verificationReceipt'::text, 'release'::text]) = '{}'::jsonb) AND ((intent -> 'undoJob'::text) ?& ARRAY['jobId'::text, 'epoch'::text]) AND (((intent -> 'undoJob'::text) - ARRAY['jobId'::text, 'epoch'::text]) = '{}'::jsonb)))),
    CONSTRAINT agent_identity_technical_source_direction_check CHECK ((direction = ANY (ARRAY['account-agent.verify'::text, 'account-agent.unverify'::text]))),
    CONSTRAINT agent_identity_technical_source_domain_generation_check CHECK ((domain_generation > 0)),
    CONSTRAINT agent_identity_technical_source_intent_check CHECK ((octet_length((intent)::text) <= 2048)),
    CONSTRAINT agent_identity_technical_source_receiving_epoch_check CHECK ((receiving_epoch > 0)),
    CONSTRAINT agent_identity_technical_source_receiving_position_check CHECK ((receiving_position > 0)),
    CONSTRAINT agent_identity_technical_source_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT agent_identity_technical_source_source_digest_check CHECK ((source_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT agent_identity_technical_source_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT agent_identity_technical_source_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT agent_identity_technical_source_workflow_id_check CHECK ((octet_length(workflow_id) <= 256)),
    CONSTRAINT agent_identity_technical_source_pkey PRIMARY KEY (route, account_id, direction, receipt_id)
);

CREATE TABLE access.agent_page (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    account_id uuid NOT NULL,
    verification_receipt_id uuid NOT NULL,
    CONSTRAINT agent_page_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT agent_page_pkey PRIMARY KEY (route, subject_id)
);

-- Created relationships live with their independent Subject, on a keyed home.
-- Reviewed relationships live with the decision on Global.
CREATE TABLE access.agent_claim (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    claim_id uuid NOT NULL,
    account_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    relationship text NOT NULL CHECK (relationship IN ('pen_name', 'representative')),
    origin text NOT NULL CHECK (origin IN ('created', 'reviewed')),
    visibility text NOT NULL CHECK (visibility IN ('private', 'public')),
    visibility_revision bigint NOT NULL DEFAULT 1 CHECK (visibility_revision > 0),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp() CHECK (isfinite(created_at)),
    ended_at timestamptz CHECK (isfinite(ended_at)),
    end_kind text CHECK (end_kind IN ('released', 'revoked')),
    transaction_id uuid NOT NULL,
    PRIMARY KEY (route, claim_id),
    CHECK (route = get_byte(uuid_send(claim_id), 10) * 256 + get_byte(uuid_send(claim_id), 11)),
    CHECK (CASE WHEN origin = 'reviewed' THEN route = 0 ELSE
        relationship = 'pen_name'
        AND route = get_byte(uuid_send(subject_id), 10) * 256 + get_byte(uuid_send(subject_id), 11)
    END),
    CHECK ((ended_at IS NULL) = (end_kind IS NULL)),
    CHECK (ended_at IS NULL OR visibility = 'private')
);

CREATE UNIQUE INDEX agent_claim_pen_holder ON access.agent_claim (route, subject_id)
    WHERE relationship = 'pen_name' AND ended_at IS NULL;
CREATE UNIQUE INDEX agent_claim_relationship ON access.agent_claim (route, account_id, subject_id, relationship)
    WHERE ended_at IS NULL;
CREATE INDEX agent_claim_account_page ON access.agent_claim (route, account_id, claim_id)
    WHERE ended_at IS NULL;
CREATE INDEX agent_claim_byline_page ON access.agent_claim (route, account_id, claim_id)
    WHERE ended_at IS NULL AND relationship = 'pen_name';
CREATE INDEX agent_claim_account_public ON access.agent_claim (route, account_id, claim_id)
    WHERE ended_at IS NULL AND visibility = 'public';
CREATE INDEX agent_claim_subject_public ON access.agent_claim (route, subject_id, claim_id)
    WHERE ended_at IS NULL AND visibility = 'public';
CREATE INDEX erasure_agent_claim_account ON access.agent_claim (account_id, route, claim_id);

-- One directory per issuer. A single source can belong to at most one live account.
-- A disconnected row retains only the last random challenge generation until account erasure.
CREATE TABLE access.external_identity (
  route integer NOT NULL CHECK (route = 0),
  provider text NOT NULL CHECK (provider ~ '^[a-z][a-z0-9_]{0,31}$'),
  account_id uuid NOT NULL,
  version uuid NOT NULL,
  source_id uuid,
  linked_at timestamptz,
  PRIMARY KEY (route, account_id, provider),
  UNIQUE (route, provider, source_id),
  CHECK ((source_id IS NULL) = (linked_at IS NULL))
);

CREATE TABLE access.agent_verification_request (
    route integer NOT NULL,
    request_id uuid NOT NULL,
    account_id uuid NOT NULL,
    account_kind text NOT NULL,
    requested_by uuid,
    catalogue_subject_id uuid NOT NULL,
    relationship text NOT NULL CHECK (relationship IN ('self', 'pen_name', 'representative')),
    visibility text NOT NULL CHECK (visibility IN ('private', 'public')),
    CONSTRAINT agent_verification_request_self_visibility_check CHECK (relationship <> 'self' OR visibility = 'public'),
    CONSTRAINT agent_verification_request_pen_holder_check CHECK (relationship <> 'pen_name' OR account_kind = 'actor'),
    CONSTRAINT agent_verification_request_approval_check CHECK (relationship = 'self' OR state <> 'approving'),
    statement text NOT NULL,
    links jsonb DEFAULT '[]'::jsonb NOT NULL,
    state text NOT NULL,
    reason text,
    problem_type text,
    problem_detail text,
    decision_receipt_id uuid,
    decided_by uuid,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT agent_verification_request_account_kind_check CHECK ((account_kind = ANY (ARRAY['actor'::text, 'organization'::text]))),
    CONSTRAINT agent_verification_request_check CHECK ((route = ((get_byte(uuid_send(request_id), 10) * 256) + get_byte(uuid_send(request_id), 11)))),
    CONSTRAINT agent_verification_request_check1 CHECK (((state = ANY (ARRAY['approving'::text, 'approved'::text, 'rejected'::text, 'failed'::text])) = (decision_receipt_id IS NOT NULL))),
    CONSTRAINT agent_verification_request_check3 CHECK (((problem_type IS NULL) = (problem_detail IS NULL))),
    CONSTRAINT agent_verification_request_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT agent_verification_request_links_check CHECK (((jsonb_typeof(links) = 'array'::text) AND (jsonb_array_length(links) <= 5))),
    CONSTRAINT agent_verification_request_problem_detail_check CHECK (((problem_detail IS NULL) OR (char_length(problem_detail) <= 512))),
    CONSTRAINT agent_verification_request_problem_type_check CHECK (((problem_type IS NULL) OR (char_length(problem_type) BETWEEN 1 AND 128))),
    CONSTRAINT agent_verification_request_reason_check CHECK (((reason IS NULL) OR (char_length(reason) <= 500))),
    CONSTRAINT agent_verification_request_route_check CHECK ((route = 0)),
    CONSTRAINT agent_verification_request_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'approving'::text, 'approved'::text, 'rejected'::text, 'withdrawn'::text, 'failed'::text]))),
    CONSTRAINT agent_verification_request_statement_check CHECK ((char_length(statement) BETWEEN 1 AND 2000)),
    CONSTRAINT agent_verification_request_updated_at_check CHECK (isfinite(updated_at)),
    CONSTRAINT agent_verification_request_pkey PRIMARY KEY (route, request_id)
);

CREATE TABLE access.auth_erasure_cut (
    cut_id uuid NOT NULL,
    participant text DEFAULT 'auth'::text NOT NULL,
    inventory_version integer DEFAULT 1 NOT NULL,
    producer_version integer DEFAULT 1 NOT NULL,
    sealed_partitions integer DEFAULT 0 NOT NULL,
    CONSTRAINT auth_erasure_cut_inventory_version_check CHECK ((inventory_version = 1)),
    CONSTRAINT auth_erasure_cut_participant_check CHECK ((participant = 'auth'::text)),
    CONSTRAINT auth_erasure_cut_producer_version_check CHECK ((producer_version = 1)),
    CONSTRAINT auth_erasure_cut_sealed_partitions_check CHECK ((sealed_partitions BETWEEN 0 AND 4096)),
    CONSTRAINT auth_erasure_cut_pkey PRIMARY KEY (cut_id)
);

CREATE TABLE access.auth_erasure_cut_partition (
    cut_id uuid NOT NULL,
    partition_no integer NOT NULL,
    generation uuid NOT NULL,
    source_epoch integer NOT NULL,
    source_owner text NOT NULL,
    source_position bigint NOT NULL,
    high_water bigint NOT NULL,
    CONSTRAINT auth_erasure_cut_partition_high_water_check CHECK ((high_water >= 0)),
    CONSTRAINT auth_erasure_cut_partition_source_position_check CHECK ((source_position >= 0)),
    CONSTRAINT auth_erasure_cut_partition_pkey PRIMARY KEY (cut_id, partition_no)
);

CREATE TABLE access.auth_erasure_live_partition (
    partition_no integer NOT NULL,
    generation uuid NOT NULL,
    source_epoch integer NOT NULL,
    source_owner text NOT NULL,
    enrollment_floor bigint NOT NULL,
    enrolled_through bigint NOT NULL,
    lineage_valid boolean DEFAULT true NOT NULL,
    CONSTRAINT auth_erasure_live_partition_check CHECK ((enrolled_through >= enrollment_floor)),
    CONSTRAINT auth_erasure_live_partition_enrollment_floor_check CHECK ((enrollment_floor >= 0)),
    CONSTRAINT auth_erasure_live_partition_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE access.auth_erasure_live_receiver (
    cut_id uuid NOT NULL,
    auth_generation text NOT NULL,
    database_identity text NOT NULL,
    inventory_entry text NOT NULL,
    inventory_version text NOT NULL,
    CONSTRAINT auth_erasure_live_receiver_auth_generation_check CHECK ((octet_length(auth_generation) BETWEEN 1 AND 1024)),
    CONSTRAINT auth_erasure_live_receiver_database_identity_check CHECK ((octet_length(database_identity) BETWEEN 1 AND 1024)),
    CONSTRAINT auth_erasure_live_receiver_inventory_entry_check CHECK ((octet_length(inventory_entry) BETWEEN 1 AND 1024)),
    CONSTRAINT auth_erasure_live_receiver_inventory_version_check CHECK ((octet_length(inventory_version) BETWEEN 1 AND 1024)),
    CONSTRAINT auth_erasure_live_receiver_pkey PRIMARY KEY (cut_id)
);

CREATE TABLE access.auth_erasure_live_subscription (
    cut_id uuid NOT NULL,
    partition_no integer NOT NULL,
    generation uuid NOT NULL,
    source_epoch integer NOT NULL,
    source_owner text NOT NULL,
    high_water bigint NOT NULL,
    arm_high_water bigint NOT NULL,
    CONSTRAINT auth_erasure_live_subscription_check CHECK ((arm_high_water >= high_water)),
    CONSTRAINT auth_erasure_live_subscription_high_water_check CHECK ((high_water >= 0)),
    CONSTRAINT auth_erasure_live_subscription_pkey PRIMARY KEY (cut_id, partition_no)
);

CREATE TABLE access.auth_erasure_obligation (
    partition_no integer NOT NULL,
    ordinal bigint NOT NULL,
    route integer NOT NULL,
    account_id uuid NOT NULL,
    version integer NOT NULL,
    at timestamp with time zone NOT NULL,
    minimum_authn_epoch bigint,
    receipt_id uuid,
    CONSTRAINT auth_erasure_obligation_check CHECK ((partition_no = (route / 16))),
    CONSTRAINT auth_erasure_obligation_check1 CHECK (((minimum_authn_epoch IS NULL) = (receipt_id IS NULL))),
    CONSTRAINT auth_erasure_obligation_minimum_authn_epoch_check CHECK ((minimum_authn_epoch > 0)),
    CONSTRAINT auth_erasure_obligation_ordinal_check CHECK ((ordinal > 0)),
    CONSTRAINT auth_erasure_obligation_version_check CHECK ((version > 0)),
    CONSTRAINT auth_erasure_obligation_pkey PRIMARY KEY (partition_no, ordinal),
    CONSTRAINT auth_erasure_obligation_route_account_id_key UNIQUE (route, account_id)
);

CREATE TABLE access.auth_history_proof (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    phase text NOT NULL,
    version integer NOT NULL,
    at timestamp with time zone NOT NULL,
    continuation_id uuid,
    receipt_id uuid,
    CONSTRAINT auth_history_proof_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT auth_history_proof_check1 CHECK ((((phase = 'native-consumed'::text) AND (continuation_id IS NOT NULL) AND (receipt_id IS NOT NULL)) OR ((phase = 'copies-erased'::text) AND (continuation_id IS NULL) AND (receipt_id IS NULL)))),
    CONSTRAINT auth_history_proof_phase_check CHECK ((phase = ANY (ARRAY['native-consumed'::text, 'copies-erased'::text]))),
    CONSTRAINT auth_history_proof_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT auth_history_proof_version_check CHECK ((version > 0)),
    CONSTRAINT auth_history_proof_pkey PRIMARY KEY (route, account_id, phase)
);

CREATE TABLE access.auth_receiving_closure (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    control_revision bigint NOT NULL,
    version integer NOT NULL,
    at timestamp with time zone NOT NULL,
    native_obligation_id bigint NOT NULL,
    closure_receipt_id uuid NOT NULL,
    physical_closure text NOT NULL,
    receiving_closure text NOT NULL,
    published_xid xid8 DEFAULT pg_current_xact_id() NOT NULL,
    continuation_id uuid,
    source_receipt_id uuid,
    CONSTRAINT auth_receiving_closure_native_obligation_id_check CHECK ((native_obligation_id > 0)),
    CONSTRAINT auth_receiving_closure_source_pair CHECK ((((continuation_id IS NULL) AND (source_receipt_id IS NULL)) OR ((continuation_id IS NOT NULL) AND (source_receipt_id IS NOT NULL)))),
    CONSTRAINT auth_receiving_closure_pkey PRIMARY KEY (route, account_id, control_revision)
);

CREATE TABLE access.auth_receiving_control (
    partition_no integer NOT NULL,
    source_generation uuid NOT NULL,
    source_epoch integer NOT NULL,
    source_owner text NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    state text DEFAULT 'owner-unavailable'::text NOT NULL,
    requested_restore text,
    database_identity text,
    receiving_incarnation text,
    restore_generation text,
    owner_installation text,
    writer_fence text,
    CONSTRAINT auth_receiving_control_check CHECK (((state <> 'active'::text) OR ((database_identity IS NOT NULL) AND (receiving_incarnation IS NOT NULL) AND (restore_generation IS NOT NULL) AND (owner_installation IS NOT NULL) AND (writer_fence IS NOT NULL) AND ((requested_restore IS NULL) OR (requested_restore = restore_generation))))),
    CONSTRAINT auth_receiving_control_database_identity_check CHECK ((octet_length(database_identity) BETWEEN 1 AND 256)),
    CONSTRAINT auth_receiving_control_owner_installation_check CHECK ((octet_length(owner_installation) BETWEEN 1 AND 256)),
    CONSTRAINT auth_receiving_control_receiving_incarnation_check CHECK ((octet_length(receiving_incarnation) BETWEEN 1 AND 256)),
    CONSTRAINT auth_receiving_control_requested_restore_check CHECK ((octet_length(requested_restore) BETWEEN 1 AND 1024)),
    CONSTRAINT auth_receiving_control_restore_generation_check CHECK ((octet_length(restore_generation) BETWEEN 1 AND 256)),
    CONSTRAINT auth_receiving_control_revision_check CHECK ((revision > 0)),
    CONSTRAINT auth_receiving_control_state_check CHECK ((state = ANY (ARRAY['owner-unavailable'::text, 'active'::text, 'quarantined'::text]))),
    CONSTRAINT auth_receiving_control_writer_fence_check CHECK ((octet_length(writer_fence) BETWEEN 1 AND 256)),
    CONSTRAINT auth_receiving_control_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE access.auth_receiving_obligation (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    version integer NOT NULL,
    at timestamp with time zone NOT NULL,
    partition_no integer NOT NULL,
    custody_revision bigint,
    physical_closure text,
    receiving_closure text,
    CONSTRAINT auth_receiving_custody_complete CHECK ((((custody_revision IS NULL) AND (physical_closure IS NULL) AND (receiving_closure IS NULL)) OR ((custody_revision IS NOT NULL) AND (custody_revision > 0) AND (physical_closure IS NOT NULL) AND (receiving_closure IS NOT NULL)))),
    CONSTRAINT auth_receiving_obligation_check CHECK ((partition_no = (route / 16))),
    CONSTRAINT auth_receiving_obligation_check1 CHECK ((((custody_revision IS NULL) AND (physical_closure IS NULL) AND (receiving_closure IS NULL)) OR ((custody_revision > 0) AND (physical_closure IS NOT NULL) AND (receiving_closure IS NOT NULL)))),
    CONSTRAINT auth_receiving_obligation_physical_closure_check CHECK ((octet_length(physical_closure) BETWEEN 1 AND 256)),
    CONSTRAINT auth_receiving_obligation_receiving_closure_check CHECK ((octet_length(receiving_closure) BETWEEN 1 AND 256)),
    CONSTRAINT auth_receiving_obligation_version_check CHECK ((version > 0)),
    CONSTRAINT auth_receiving_obligation_pkey PRIMARY KEY (route, account_id)
);

CREATE TABLE access.committed_continuation (
    route integer NOT NULL,
    continuation_id uuid NOT NULL,
    account_id uuid NOT NULL,
    operation_key text NOT NULL,
    operation_digest text NOT NULL,
    command_key_prefix text NOT NULL,
    barrier_receipt_id uuid NOT NULL,
    barrier_transaction_id uuid NOT NULL,
    minimum_authn_epoch bigint NOT NULL,
    prior_handle text,
    prior_operator_account_id uuid,
    prior_reservation_id uuid,
    allowlist jsonb NOT NULL,
    digest text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    committed_expires_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    completions jsonb DEFAULT '[]'::jsonb NOT NULL,
    erasure_row_id uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT committed_continuation_allowlist_check CHECK (access.committed_continuation_entries(allowlist, 1, 4, false)),
    CONSTRAINT committed_continuation_check CHECK ((route = ((get_byte(uuid_send(continuation_id), 10) * 256) + get_byte(uuid_send(continuation_id), 11)))),
    CONSTRAINT committed_continuation_check1 CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT committed_continuation_check2 CHECK ((((prior_operator_account_id IS NULL) AND (prior_reservation_id IS NULL)) OR ((prior_operator_account_id IS NOT NULL) AND (prior_reservation_id IS NOT NULL)))),
    CONSTRAINT committed_continuation_check4 CHECK ((expires_at >= committed_expires_at)),
    CONSTRAINT committed_continuation_command_key_prefix_check CHECK ((command_key_prefix ~ '^wf:[0-9a-f]{64}$'::text)),
    CONSTRAINT committed_continuation_completions_check CHECK (access.committed_continuation_entries(completions, 0, 4, true)),
    CONSTRAINT committed_continuation_digest_check CHECK ((digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT committed_continuation_lifetime_check CHECK (((committed_expires_at > created_at) AND (committed_expires_at <= (created_at + '00:05:00'::interval)))),
    CONSTRAINT committed_continuation_minimum_authn_epoch_check CHECK ((minimum_authn_epoch > 0)),
    CONSTRAINT committed_continuation_operation_digest_check CHECK ((operation_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT committed_continuation_operation_key_check CHECK ((length(operation_key) BETWEEN 1 AND 128)),
    CONSTRAINT committed_continuation_prior_handle_check CHECK (((prior_handle IS NULL) OR (prior_handle ~ '^[a-z0-9][a-z0-9_-]{0,63}$'::text))),
    CONSTRAINT committed_continuation_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT committed_continuation_pkey PRIMARY KEY (route, continuation_id),
    CONSTRAINT committed_continuation_route_operation_key_key UNIQUE (route, operation_key)
);

CREATE TABLE access.committed_continuation_completion (
    route integer NOT NULL,
    continuation_id uuid NOT NULL,
    step text NOT NULL,
    target text NOT NULL,
    key text NOT NULL,
    digest text NOT NULL,
    receipt_id uuid NOT NULL,
    receipt_key text,
    receipt_digest text,
    erasure_row_id uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT committed_continuation_business_receipt_check CHECK (((receipt_key IS NULL) = (receipt_digest IS NULL))),
    CONSTRAINT committed_continuation_completion_check CHECK ((route = ((get_byte(uuid_send(continuation_id), 10) * 256) + get_byte(uuid_send(continuation_id), 11)))),
    CONSTRAINT committed_continuation_completion_digest_check CHECK ((digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT committed_continuation_completion_key_check CHECK ((length(key) BETWEEN 1 AND 240)),
    CONSTRAINT committed_continuation_completion_receipt_digest_check CHECK ((receipt_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT committed_continuation_completion_receipt_key_check CHECK ((length(receipt_key) BETWEEN 1 AND 256)),
    CONSTRAINT committed_continuation_completion_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT committed_continuation_completion_step_check CHECK ((step ~ '^[a-z][a-z0-9-]{0,63}$'::text)),
    CONSTRAINT committed_continuation_completion_target_check CHECK ((length(target) BETWEEN 1 AND 128)),
    CONSTRAINT committed_continuation_completion_pkey PRIMARY KEY (route, continuation_id, step, target, key)
);

CREATE TABLE access.committed_continuation_entry (
    route integer NOT NULL,
    continuation_id uuid NOT NULL,
    step text NOT NULL,
    target text NOT NULL,
    key text NOT NULL,
    digest text NOT NULL,
    erasure_row_id uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT committed_continuation_entry_digest_check CHECK ((digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT committed_continuation_entry_key_check CHECK ((length(key) BETWEEN 1 AND 240)),
    CONSTRAINT committed_continuation_entry_step_check CHECK ((step ~ '^[a-z][a-z0-9-]{0,63}$'::text)),
    CONSTRAINT committed_continuation_entry_target_check CHECK ((length(target) BETWEEN 1 AND 128)),
    CONSTRAINT committed_continuation_entry_pkey PRIMARY KEY (route, continuation_id, step, target, key)
);

CREATE TABLE access.credential_floor_receipt (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    opening_receipt_id uuid NOT NULL,
    receipt_id uuid NOT NULL,
    operation_key text NOT NULL,
    effect_reference text NOT NULL,
    effect_digest text NOT NULL,
    purpose text NOT NULL,
    previous_floor bigint NOT NULL,
    minimum_authn_epoch bigint NOT NULL,
    fenced boolean NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT credential_floor_receipt_check CHECK ((minimum_authn_epoch = (previous_floor + 1))),
    CONSTRAINT credential_floor_receipt_check1 CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT credential_floor_receipt_previous_floor_check CHECK ((previous_floor > 0)),
    CONSTRAINT credential_floor_receipt_purpose_check CHECK ((purpose = ANY (ARRAY['set-password'::text, 'remove-password'::text, 'remove-key'::text, 'remove-passkey'::text]))),
    CONSTRAINT credential_floor_receipt_pkey PRIMARY KEY (route, account_id, opening_receipt_id)
);

CREATE TABLE access.current_action_grant_due (
    subject_kind text NOT NULL,
    subject_id uuid NOT NULL,
    subject_role text NOT NULL,
    action text NOT NULL,
    due_at timestamp with time zone NOT NULL,
    interval_key bigint NOT NULL,
    CONSTRAINT current_action_grant_due_interval_key_due_at_key UNIQUE (interval_key, due_at),
    CONSTRAINT current_action_grant_due_pkey PRIMARY KEY (subject_kind, subject_id, subject_role, action, due_at, interval_key)
);

CREATE TABLE access.current_action_grant_frontier (
    subject_route integer NOT NULL,
    version bigint NOT NULL,
    processed_at timestamp with time zone NOT NULL,
    CONSTRAINT current_action_grant_frontier_pkey PRIMARY KEY (subject_route)
);

CREATE TABLE access.current_action_grant_install (
    singleton boolean DEFAULT true NOT NULL,
    epoch uuid DEFAULT gen_random_uuid() NOT NULL,
    cut bigint NOT NULL,
    after_key bigint DEFAULT 0 NOT NULL,
    installed_at timestamp with time zone NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT current_action_grant_install_singleton_check CHECK (singleton),
    CONSTRAINT current_action_grant_install_pkey PRIMARY KEY (singleton)
);

CREATE TABLE access.current_action_grant_key (
    subject_kind text NOT NULL,
    subject_id uuid NOT NULL,
    subject_role text NOT NULL,
    action text NOT NULL,
    route integer NOT NULL,
    resource_id uuid NOT NULL,
    interval_key bigint NOT NULL,
    CONSTRAINT current_action_grant_key_interval_key_key UNIQUE (interval_key),
    CONSTRAINT current_action_grant_key_pkey PRIMARY KEY (subject_kind, subject_id, subject_role, action, route, resource_id, interval_key)
);

CREATE TABLE access.current_resource_role_due (
    route integer NOT NULL,
    resource_id uuid NOT NULL,
    due_at timestamp with time zone NOT NULL,
    interval_key bigint NOT NULL,
    subject_kind text,
    subject_id uuid,
    subject_role text,
    grant_role text,
    initial_ballot boolean DEFAULT false NOT NULL,
    explicit_interval_key bigint GENERATED ALWAYS AS (
CASE
    WHEN (NOT initial_ballot) THEN interval_key
    ELSE NULL::bigint
END) STORED,
    CONSTRAINT current_resource_role_due_pkey PRIMARY KEY (route, resource_id, due_at, interval_key)
);

CREATE TABLE access.current_resource_role_frontier (
    route integer NOT NULL,
    resource_id uuid NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    processed_at timestamp with time zone NOT NULL,
    CONSTRAINT current_resource_role_frontier_pkey PRIMARY KEY (route, resource_id)
);

CREATE TABLE access.current_resource_role_install (
    singleton boolean DEFAULT true NOT NULL,
    cut bigint NOT NULL,
    after_key bigint DEFAULT 0 NOT NULL,
    initialized_at timestamp with time zone NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT current_resource_role_install_singleton_check CHECK (singleton),
    CONSTRAINT current_resource_role_install_pkey PRIMARY KEY (singleton)
);

CREATE TABLE access.current_resource_role_key (
    route integer NOT NULL,
    resource_id uuid NOT NULL,
    grant_role text NOT NULL,
    subject_kind text NOT NULL,
    subject_id uuid NOT NULL,
    subject_role text NOT NULL,
    interval_key bigint NOT NULL,
    initial_ballot boolean DEFAULT false NOT NULL,
    explicit_interval_key bigint GENERATED ALWAYS AS (
CASE
    WHEN (NOT initial_ballot) THEN interval_key
    ELSE NULL::bigint
END) STORED,
    CONSTRAINT current_resource_role_key_pkey PRIMARY KEY (route, resource_id, grant_role, subject_kind, subject_id, subject_role, interval_key)
);

CREATE TABLE access.current_resource_role_subject_frontier (
    subject_route integer NOT NULL,
    version bigint NOT NULL,
    processed_at timestamp with time zone NOT NULL,
    CONSTRAINT current_resource_role_subject_frontier_pkey PRIMARY KEY (subject_route)
);

CREATE TABLE access.current_resource_role_subject_install (
    singleton boolean DEFAULT true NOT NULL,
    epoch uuid DEFAULT gen_random_uuid() NOT NULL,
    cut bigint NOT NULL,
    after_key bigint DEFAULT 0 NOT NULL,
    initialized_at timestamp with time zone NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT current_resource_role_subject_install_singleton_check CHECK (singleton),
    CONSTRAINT current_resource_role_subject_install_pkey PRIMARY KEY (singleton)
);

CREATE TABLE access.discovery_missing_home (
    partition_no integer NOT NULL,
    CONSTRAINT discovery_missing_home_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT discovery_missing_home_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE access.erasure (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    version integer NOT NULL,
    at timestamp with time zone NOT NULL,
    completed_at timestamp with time zone,
    frontier jsonb,
    workflow_until bigint,
    auth_obligation_indexed boolean DEFAULT false NOT NULL,
    dispatch_turn bigint DEFAULT 0 NOT NULL,
    CONSTRAINT erasure_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT erasure_check1 CHECK (((completed_at IS NULL) OR (completed_at >= at))),
    CONSTRAINT erasure_dispatch_turn_check CHECK ((dispatch_turn >= 0)),
    CONSTRAINT erasure_frontier_check CHECK (((frontier IS NULL) OR (jsonb_typeof(frontier) = 'array'::text))),
    CONSTRAINT erasure_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT erasure_version_check CHECK ((version > 0)),
    CONSTRAINT erasure_pkey PRIMARY KEY (route, account_id)
);

CREATE TABLE access.erasure_acknowledgement (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    participant text NOT NULL,
    outcome text NOT NULL,
    retained jsonb DEFAULT '[]'::jsonb NOT NULL,
    resolutions jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT erasure_acknowledgement_outcome_check CHECK ((outcome = ANY (ARRAY['erased'::text, 'none'::text]))),
    CONSTRAINT erasure_acknowledgement_participant_check CHECK ((length(participant) BETWEEN 1 AND 64)),
    CONSTRAINT erasure_acknowledgement_resolutions_check CHECK ((jsonb_typeof(resolutions) = 'object'::text)),
    CONSTRAINT erasure_acknowledgement_retained_check CHECK (((jsonb_typeof(retained) = 'array'::text) AND (jsonb_array_length(retained) <= 16) AND ((outcome = 'erased'::text) OR (retained = '[]'::jsonb)))),
    CONSTRAINT erasure_acknowledgement_pkey PRIMARY KEY (route, account_id, participant)
);

CREATE TABLE access.erasure_continuation_role (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    artifact text NOT NULL,
    row_id uuid NOT NULL,
    CONSTRAINT erasure_continuation_role_artifact_check CHECK ((artifact = ANY (ARRAY['root'::text, 'entry'::text, 'completion'::text, 'page'::text]))),
    CONSTRAINT erasure_continuation_role_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT erasure_continuation_role_pkey PRIMARY KEY (account_id, route, artifact, row_id)
);

CREATE TABLE access.erasure_late_item (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    participant text NOT NULL,
    locator text NOT NULL,
    resolved_at timestamp with time zone,
    CONSTRAINT erasure_late_item_locator_check CHECK (((locator COLLATE "C") ~ '^[ -~]{1,255}$'::text)),
    CONSTRAINT erasure_late_item_pkey PRIMARY KEY (route, account_id, participant, locator)
);

CREATE TABLE access.erasure_locator_work (
    workflow_id text NOT NULL,
    effect text NOT NULL,
    opened_at bigint NOT NULL,
    state text DEFAULT 'open'::text NOT NULL,
    resolution_transaction_id uuid,
    CONSTRAINT erasure_locator_work_check CHECK (((state = 'resolved'::text) = (resolution_transaction_id IS NOT NULL))),
    CONSTRAINT erasure_locator_work_state_check CHECK ((state = ANY (ARRAY['open'::text, 'done'::text, 'resolved'::text]))),
    CONSTRAINT erasure_locator_work_pkey PRIMARY KEY (workflow_id)
);

CREATE TABLE access.erasure_native_blocked (
    progress_id uuid NOT NULL,
    phase integer NOT NULL,
    page integer NOT NULL,
    consumer_index integer DEFAULT 0 NOT NULL,
    reason text NOT NULL,
    CONSTRAINT erasure_native_blocked_consumer_index_check CHECK (((consumer_index >= 0) AND (consumer_index < 100))),
    CONSTRAINT erasure_native_blocked_page_check CHECK ((page >= 0)),
    CONSTRAINT erasure_native_blocked_phase_check CHECK ((phase >= 0)),
    CONSTRAINT erasure_native_blocked_reason_check CHECK ((reason = ANY (ARRAY['handle-consumer'::text, 'membership-terminal-consumer'::text, 'organization-close-consumer'::text, 'verification-decision-consumer'::text, 'verification-reversal-consumer'::text, 'controller-transition-consumer'::text, 'rating-controller-projection-custody'::text, 'organization-cursor-cutover'::text, 'rate-binding-deployment-coverage'::text, 'auth-fence-release-witness-unavailable'::text, 'continuation-barrier-consumer'::text, 'deletion-local-consumer'::text, 'native-terminal-consumer'::text, 'approval-consumer-proof-unavailable'::text, 'opening-consumer-proof-unavailable'::text, 'credential-consumer-proof-unavailable'::text, 'continuation-child-consumer'::text, 'operator-page-consumer'::text, 'terminal-inventory'::text, 'account-discovery-consumer'::text, 'verification-source-custody'::text, 'realm-succession-source-custody'::text, 'live-copy-original-role-coverage'::text]))),
    CONSTRAINT erasure_native_blocked_pkey PRIMARY KEY (progress_id, phase)
);

CREATE TABLE access.erasure_native_consumed_child (
    route integer NOT NULL,
    continuation_id uuid NOT NULL,
    artifact text NOT NULL,
    entry_key bytea NOT NULL,
    progress_id uuid NOT NULL,
    CONSTRAINT erasure_native_consumed_child_artifact_check CHECK ((artifact = ANY (ARRAY['entry'::text, 'completion'::text, 'page'::text]))),
    CONSTRAINT erasure_native_consumed_child_entry_key_check CHECK ((octet_length(entry_key) = 32)),
    CONSTRAINT erasure_native_consumed_child_pkey PRIMARY KEY (route, continuation_id, artifact, entry_key)
);

CREATE TABLE access.erasure_native_coverage (
    name text NOT NULL,
    covered boolean NOT NULL,
    CONSTRAINT erasure_native_coverage_name_check CHECK ((name = 'rate-account-binding'::text)),
    CONSTRAINT erasure_native_coverage_pkey PRIMARY KEY (name)
);

CREATE TABLE access.erasure_native_progress (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    progress_id uuid NOT NULL,
    phase_count integer NOT NULL,
    account_phase integer NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    phase integer DEFAULT 0 NOT NULL,
    page integer DEFAULT 0 NOT NULL,
    pending text,
    retry_phase integer DEFAULT '-1'::integer NOT NULL,
    native_complete_at timestamp with time zone,
    dispatch_turn bigint DEFAULT 0 NOT NULL,
    CONSTRAINT erasure_native_progress_dispatch_turn_check CHECK ((dispatch_turn >= 0)),
    CONSTRAINT erasure_native_progress_page_check CHECK ((page >= 0)),
    CONSTRAINT erasure_native_progress_pending_check CHECK ((pending = ANY (ARRAY['handle-consumer'::text, 'native-inventory'::text, 'shared-history-producer'::text]))),
    CONSTRAINT erasure_native_progress_phase_check CHECK (phase BETWEEN 0 AND phase_count),
    CONSTRAINT erasure_native_progress_inventory_check CHECK (account_phase >= 0 AND account_phase < phase_count),
    CONSTRAINT erasure_native_progress_retry_phase_check CHECK ((retry_phase >= '-1'::integer)),
    CONSTRAINT erasure_native_progress_version_check CHECK ((version = 1)),
    CONSTRAINT erasure_native_progress_pkey PRIMARY KEY (route, account_id),
    CONSTRAINT erasure_native_progress_progress_id_key UNIQUE (progress_id)
);

CREATE TABLE access.erasure_progress (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    store text NOT NULL,
    role text NOT NULL,
    partition_no integer NOT NULL,
    cursor text[],
    state text DEFAULT 'discovering'::text NOT NULL,
    last_page integer DEFAULT '-1'::integer NOT NULL,
    result jsonb,
    CONSTRAINT erasure_progress_last_page_check CHECK ((last_page >= '-1'::integer)),
    CONSTRAINT erasure_progress_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT erasure_progress_result_check CHECK ((octet_length((result)::text) <= 65536)),
    CONSTRAINT erasure_progress_state_check CHECK ((state = ANY (ARRAY['discovering'::text, 'discovered'::text]))),
    CONSTRAINT erasure_progress_pkey PRIMARY KEY (route, account_id, store, role)
);

CREATE TABLE access.exposure_opening (
    "group" text NOT NULL,
    valid tstzrange NOT NULL,
    transaction_id uuid NOT NULL,
    route integer DEFAULT 0 NOT NULL,
    CONSTRAINT exposure_opening_group_check CHECK (("group" ~ '^[a-z][a-z_-]{0,62}$'::text)),
    CONSTRAINT exposure_opening_route_check CHECK ((route = 0)),
    CONSTRAINT exposure_opening_valid_check CHECK (((NOT isempty(valid)) AND (NOT lower_inf(valid)) AND lower_inc(valid) AND (NOT upper_inc(valid)))),
    CONSTRAINT exposure_opening_pkey PRIMARY KEY (route, "group", valid WITHOUT OVERLAPS)
);

CREATE TABLE access.governance_bootstrap (
    route integer NOT NULL,
    resource_id uuid NOT NULL,
    account_id uuid,
    transaction_id uuid,
    CONSTRAINT governance_bootstrap_attribution_check CHECK (((account_id IS NULL) = (transaction_id IS NULL))),
    CONSTRAINT governance_bootstrap_check CHECK ((route = ((get_byte(uuid_send(resource_id), 10) * 256) + get_byte(uuid_send(resource_id), 11)))),
    CONSTRAINT governance_bootstrap_resource_id_check CHECK ((resource_id = '00000000-0000-8000-8000-000000000000'::uuid)),
    CONSTRAINT governance_bootstrap_route_check CHECK ((route = 0)),
    CONSTRAINT governance_bootstrap_pkey PRIMARY KEY (route, resource_id)
);

CREATE TABLE access.governance_reach (
    route integer NOT NULL,
    transaction_id uuid NOT NULL,
    action text NOT NULL,
    resource_id uuid NOT NULL,
    actor_account_id uuid NOT NULL,
    CONSTRAINT governance_reach_action_check CHECK ((action = ANY (ARRAY['moderation:takedown'::text, 'moderation:read_reports'::text, 'access:grant'::text]))),
    CONSTRAINT governance_reach_check CHECK ((route = ((get_byte(uuid_send(resource_id), 10) * 256) + get_byte(uuid_send(resource_id), 11)))),
    CONSTRAINT governance_reach_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT governance_reach_pkey PRIMARY KEY (route, transaction_id, action, resource_id)
);

CREATE TABLE access.handle_claim (
    route integer NOT NULL,
    normalized_handle text NOT NULL COLLATE pg_catalog."C",
    account_id uuid,
    state text NOT NULL,
    expires_at timestamp with time zone,
    reserved_until timestamp with time zone,
    transaction_id uuid,
    reservation_id uuid,
    hold_operation_id text,
    hold_expected_handle text,
    former_until timestamp with time zone,
    discovery_revision bigint DEFAULT 0 NOT NULL,
    discovery_registration_parent bigint,
    discovery_registration_writes integer,
    CONSTRAINT handle_claim_check CHECK ((route = ((get_byte(sha256(convert_to(normalized_handle, 'UTF8'::name)), 0) * 256) + get_byte(sha256(convert_to(normalized_handle, 'UTF8'::name)), 1)))),
    CONSTRAINT handle_claim_disposition CHECK ((((state = 'retired'::text) AND (account_id IS NULL) AND (transaction_id IS NULL) AND (expires_at IS NULL) AND (reserved_until IS NULL) AND (reservation_id IS NULL) AND (hold_operation_id IS NULL) AND (hold_expected_handle IS NULL) AND (former_until IS NULL)) OR ((state = ANY (ARRAY['pending'::text, 'active'::text, 'reserved'::text])) AND (account_id IS NOT NULL) AND (transaction_id IS NOT NULL) AND (((state = 'pending'::text) AND (expires_at IS NOT NULL) AND (reserved_until IS NULL)) OR ((state = 'active'::text) AND (expires_at IS NULL) AND (reserved_until IS NULL)) OR ((state = 'reserved'::text) AND (expires_at IS NULL) AND (reserved_until IS NOT NULL)))))),
    CONSTRAINT handle_claim_former_until_check CHECK (((former_until IS NULL) OR (state = ANY (ARRAY['pending'::text, 'reserved'::text])))),
    CONSTRAINT handle_claim_normalized_handle_check CHECK ((normalized_handle ~ '^[a-z0-9][a-z0-9_-]{0,63}$'::text)),
    CONSTRAINT handle_claim_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT handle_claim_pkey PRIMARY KEY (route, normalized_handle)
);

CREATE TABLE access.lifecycle_coordination (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    reservation_id uuid NOT NULL,
    related_account_id uuid NOT NULL,
    purpose text NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT lifecycle_coordination_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT lifecycle_coordination_purpose_check CHECK ((purpose = ANY (ARRAY['membership'::text, 'operator'::text, 'live-copy'::text]))),
    CONSTRAINT lifecycle_coordination_pkey PRIMARY KEY (route, account_id, reservation_id)
);

CREATE TABLE access.lifecycle_fence_receipt (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    receipt_id uuid NOT NULL,
    minimum_authn_epoch bigint NOT NULL,
    kind text NOT NULL,
    prior_operator_account_id uuid,
    transaction_id uuid NOT NULL,
    operator_account_id uuid,
    operator_reservation_id uuid,
    operator_continuation_id uuid,
    barrier_purpose text,
    CONSTRAINT lifecycle_fence_barrier_purpose CHECK (((barrier_purpose IS NULL) OR ((kind = 'fence'::text) AND (prior_operator_account_id IS NULL) AND (barrier_purpose = ANY (ARRAY['consent-reduction'::text, 'recovery'::text, 'email-change'::text]))))),
    CONSTRAINT lifecycle_fence_operator_origin CHECK ((((operator_account_id IS NULL) AND (operator_reservation_id IS NULL) AND (operator_continuation_id IS NULL)) OR ((operator_account_id IS NOT NULL) AND (operator_reservation_id IS NOT NULL) AND (operator_continuation_id IS NOT NULL)))),
    CONSTRAINT lifecycle_fence_receipt_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT lifecycle_fence_receipt_kind_check CHECK ((kind = ANY (ARRAY['fence'::text, 'tombstone'::text]))),
    CONSTRAINT lifecycle_fence_receipt_minimum_authn_epoch_check CHECK ((minimum_authn_epoch > 0)),
    CONSTRAINT lifecycle_fence_receipt_pkey PRIMARY KEY (route, account_id, receipt_id)
);

-- A command can retire its fence only after both sides of the reversal
-- have crossed delivery. No historical text, actor or reason is copied.
CREATE TABLE access.reinstated_fence (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    receipt_id uuid NOT NULL,
    release_receipt_id uuid,
    release_transaction_id uuid NOT NULL,
    source_continuation uuid,
    release_continuation uuid,
    PRIMARY KEY (route,account_id,receipt_id),
    UNIQUE (route,account_id,release_receipt_id),
    CHECK ((source_continuation IS NULL)=(release_continuation IS NULL)),
    CHECK (release_receipt_id IS NOT NULL OR source_continuation IS NOT NULL),
    FOREIGN KEY (route,account_id,receipt_id)
      REFERENCES access.lifecycle_fence_receipt (route,account_id,receipt_id) ON DELETE CASCADE
);

-- Job completion survives retirement of its last page. The command
-- coordinate lets shared history still verify a consumed original.
CREATE TABLE access.governance_delivery (
    route integer NOT NULL,
    transaction_id uuid NOT NULL,
    continuation_id uuid NOT NULL,
    consumed boolean DEFAULT false NOT NULL,
    PRIMARY KEY (route,transaction_id)
);

CREATE TABLE access.lifecycle_handle_effect (
    route integer NOT NULL,
    normalized_handle text NOT NULL,
    account_id uuid NOT NULL,
    reservation_id uuid NOT NULL,
    operation_id text NOT NULL,
    effect text NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT lifecycle_handle_effect_effect_check CHECK ((effect = ANY (ARRAY['active'::text, 'reserved'::text]))),
    CONSTRAINT lifecycle_handle_effect_pkey PRIMARY KEY (route, normalized_handle, account_id, reservation_id, operation_id, effect)
);

CREATE TABLE access.lifecycle_handle_operation (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    operation_id text NOT NULL,
    handle text NOT NULL,
    reservation_id uuid NOT NULL,
    expected_handle text,
    old_reservation_id uuid,
    state text NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT lifecycle_handle_operation_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT lifecycle_handle_operation_state_check CHECK ((state = ANY (ARRAY['published'::text, 'completed'::text, 'cancelled'::text]))),
    CONSTRAINT lifecycle_handle_operation_pkey PRIMARY KEY (route, account_id, operation_id)
);

CREATE TABLE access.lifecycle_membership_slot (
    route integer NOT NULL,
    organization_id uuid NOT NULL,
    member_account_id uuid NOT NULL,
    reservation_id uuid NOT NULL,
    terminal boolean DEFAULT false NOT NULL,
    transaction_id uuid NOT NULL,
    erasure_row_id uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT lifecycle_membership_slot_check CHECK ((route = ((get_byte(uuid_send(organization_id), 10) * 256) + get_byte(uuid_send(organization_id), 11)))),
    CONSTRAINT lifecycle_membership_slot_pkey PRIMARY KEY (route, organization_id, member_account_id, reservation_id)
);

CREATE TABLE access.lifecycle_registration_expiry (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    reservation_id uuid NOT NULL,
    handle text NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT lifecycle_registration_expiry_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT lifecycle_registration_expiry_pkey PRIMARY KEY (route, account_id, reservation_id)
);

-- Spend an expired registration once at its handle home, even after the name changes hands.
CREATE TABLE access.lifecycle_registration_retirement (
    route integer NOT NULL,
    reservation_id uuid NOT NULL,
    CONSTRAINT lifecycle_registration_retirement_route CHECK ((route = ((get_byte(uuid_send(reservation_id), 10) * 256) + get_byte(uuid_send(reservation_id), 11)))),
    CONSTRAINT lifecycle_registration_retirement_version CHECK (uuid_extract_version(reservation_id) IS NOT DISTINCT FROM 8),
    CONSTRAINT lifecycle_registration_retirement_pkey PRIMARY KEY (route, reservation_id)
);

CREATE TABLE access.live_copy_bootstrap (
    partition_no integer NOT NULL,
    after_route integer NOT NULL,
    after_subject uuid NOT NULL,
    after_collection uuid NOT NULL,
    covered boolean DEFAULT false NOT NULL,
    sales_after_route integer NOT NULL,
    sales_after_creator uuid NOT NULL,
    sales_after_order uuid NOT NULL,
    sales_covered boolean DEFAULT false NOT NULL,
    work_after_route integer NOT NULL,
    work_after_order uuid NOT NULL,
    work_covered boolean DEFAULT false NOT NULL,
    receipt_after_position bigint DEFAULT 0 NOT NULL,
    receipt_after_event integer DEFAULT '-1'::integer NOT NULL,
    receipts_covered boolean DEFAULT false NOT NULL,
    CONSTRAINT live_copy_bootstrap_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE access.live_copy_business_inventory (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    kind text NOT NULL,
    locator jsonb NOT NULL,
    CONSTRAINT live_copy_business_inventory_kind_check CHECK ((kind = ANY (ARRAY['commerce-work'::text, 'commerce-receipt'::text]))),
    CONSTRAINT live_copy_business_inventory_locator_check CHECK ((octet_length((locator)::text) <= 1024)),
    CONSTRAINT live_copy_business_inventory_pkey PRIMARY KEY (route, account_id, kind, locator)
);

CREATE TABLE access.live_copy_domain (
    partition_no integer NOT NULL,
    domain_id uuid DEFAULT gen_random_uuid() NOT NULL,
    node text NOT NULL,
    epoch integer NOT NULL,
    admitted_position bigint NOT NULL,
    state text NOT NULL,
    CONSTRAINT live_copy_domain_admitted_position_check CHECK ((admitted_position >= 0)),
    CONSTRAINT live_copy_domain_epoch_check CHECK ((epoch > 0)),
    CONSTRAINT live_copy_domain_state_check CHECK ((state = ANY (ARRAY['active'::text, 'isolated'::text]))),
    CONSTRAINT live_copy_domain_domain_id_key UNIQUE (domain_id),
    CONSTRAINT live_copy_domain_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE access.live_copy_gate (
    route integer NOT NULL,
    source_domain uuid NOT NULL,
    transition_id uuid NOT NULL,
    receiver_domain uuid NOT NULL,
    receiver_epoch integer NOT NULL,
    module text NOT NULL,
    effect_key jsonb,
    payload jsonb,
    roles jsonb,
    outcome text NOT NULL,
    result_id uuid DEFAULT gen_random_uuid() NOT NULL,
    retired boolean DEFAULT false NOT NULL,
    applying_transaction xid8 DEFAULT pg_current_xact_id() NOT NULL,
    CONSTRAINT live_copy_gate_check CHECK ((retired OR ((effect_key IS NOT NULL) AND (payload IS NOT NULL) AND (roles IS NOT NULL)))),
    CONSTRAINT live_copy_gate_effect_key_check CHECK (((effect_key IS NULL) OR (octet_length((effect_key)::text) <= 1024))),
    CONSTRAINT live_copy_gate_module_check CHECK ((module = ANY (ARRAY['commerce.creator-sale'::text, 'library.subject-listing'::text]))),
    CONSTRAINT live_copy_gate_outcome_check CHECK ((outcome = ANY (ARRAY['applying'::text, 'applied'::text, 'cancelled'::text, 'superseded'::text]))),
    CONSTRAINT live_copy_gate_payload_check CHECK (((payload IS NULL) OR (octet_length((payload)::text) <= 8192))),
    CONSTRAINT live_copy_gate_roles_check CHECK (((roles IS NULL) OR ((jsonb_array_length(roles) <= 64) AND (octet_length((roles)::text) <= 8192)))),
    CONSTRAINT live_copy_gate_pkey PRIMARY KEY (route, source_domain, transition_id)
);

CREATE TABLE access.live_copy_hold (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    transition_id uuid NOT NULL,
    source_route integer NOT NULL,
    source_domain uuid NOT NULL,
    source_transaction_id uuid NOT NULL,
    receiver_route integer NOT NULL,
    receiver_domain uuid NOT NULL,
    receiver_epoch integer NOT NULL,
    account_domain uuid NOT NULL,
    roles integer NOT NULL,
    role_index integer NOT NULL,
    reservation_id uuid NOT NULL,
    result_id uuid,
    outcome text,
    CONSTRAINT live_copy_hold_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT live_copy_hold_check1 CHECK (((result_id IS NULL) = (outcome IS NULL))),
    CONSTRAINT live_copy_hold_outcome_check CHECK ((outcome = ANY (ARRAY['applied'::text, 'cancelled'::text, 'superseded'::text]))),
    CONSTRAINT live_copy_hold_role_index_check CHECK ((role_index BETWEEN 0 AND 63)),
    CONSTRAINT live_copy_hold_roles_check CHECK ((roles BETWEEN 1 AND 262143)),
    CONSTRAINT live_copy_hold_pkey PRIMARY KEY (route, account_id, source_domain, transition_id),
    CONSTRAINT live_copy_hold_route_account_id_reservation_id_key UNIQUE (route, account_id, reservation_id)
);

CREATE TABLE access.live_copy_inventory (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    item text NOT NULL,
    source_domain uuid NOT NULL,
    transition_id uuid NOT NULL,
    CONSTRAINT live_copy_inventory_item_check CHECK ((item = ANY (ARRAY['source'::text, 'hold'::text, 'receiver'::text]))),
    CONSTRAINT live_copy_inventory_pkey PRIMARY KEY (route, account_id, item, source_domain, transition_id)
);

CREATE TABLE access.live_copy_role_gate (
    route integer NOT NULL,
    source_domain uuid NOT NULL,
    transition_id uuid NOT NULL,
    role_index integer NOT NULL,
    result_id uuid,
    outcome text,
    CONSTRAINT live_copy_role_gate_check CHECK (((result_id IS NULL) = (outcome IS NULL))),
    CONSTRAINT live_copy_role_gate_outcome_check CHECK ((outcome = ANY (ARRAY['applied'::text, 'cancelled'::text, 'superseded'::text]))),
    CONSTRAINT live_copy_role_gate_role_index_check CHECK ((role_index BETWEEN 0 AND 63)),
    CONSTRAINT live_copy_role_gate_pkey PRIMARY KEY (route, source_domain, transition_id, role_index)
);

CREATE TABLE access.live_copy_seal (
    partition_no integer NOT NULL,
    account_id uuid NOT NULL,
    sealed boolean DEFAULT false NOT NULL,
    CONSTRAINT live_copy_seal_pkey PRIMARY KEY (partition_no, account_id)
);

CREATE TABLE access.live_copy_transition (
    route integer NOT NULL,
    transition_id uuid NOT NULL,
    module text NOT NULL,
    source_domain uuid NOT NULL,
    source_epoch integer NOT NULL,
    effect_key jsonb NOT NULL,
    effect_digest bytea NOT NULL,
    receiver_route integer NOT NULL,
    receiver_domain uuid NOT NULL,
    receiver_epoch integer NOT NULL,
    payload jsonb,
    roles jsonb,
    state text DEFAULT 'pending'::text NOT NULL,
    result_id uuid,
    outcome text,
    next_run timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT live_copy_transition_check CHECK ((route = ((get_byte(uuid_send(transition_id), 10) * 256) + get_byte(uuid_send(transition_id), 11)))),
    CONSTRAINT live_copy_transition_check1 CHECK (((result_id IS NULL) = (outcome IS NULL))),
    CONSTRAINT live_copy_transition_check2 CHECK (((state = 'pending'::text) = (result_id IS NULL))),
    CONSTRAINT live_copy_transition_check3 CHECK (((state = 'retired'::text) OR ((payload IS NOT NULL) AND (roles IS NOT NULL)))),
    CONSTRAINT live_copy_transition_effect_digest_check CHECK ((octet_length(effect_digest) = 32)),
    CONSTRAINT live_copy_transition_effect_key_check CHECK ((octet_length((effect_key)::text) <= 1024)),
    CONSTRAINT live_copy_transition_module_check CHECK ((module = ANY (ARRAY['commerce.creator-sale'::text, 'library.subject-listing'::text]))),
    CONSTRAINT live_copy_transition_outcome_check CHECK ((outcome = ANY (ARRAY['applied'::text, 'cancelled'::text, 'superseded'::text]))),
    CONSTRAINT live_copy_transition_payload_check CHECK (((payload IS NULL) OR (octet_length((payload)::text) <= 8192))),
    CONSTRAINT live_copy_transition_receiver_epoch_check CHECK ((receiver_epoch > 0)),
    CONSTRAINT live_copy_transition_receiver_route_check CHECK ((receiver_route BETWEEN 0 AND 65535)),
    CONSTRAINT live_copy_transition_roles_check CHECK (((roles IS NULL) OR ((jsonb_typeof(roles) = 'array'::text) AND (jsonb_array_length(roles) <= 64) AND (octet_length((roles)::text) <= 8192)))),
    CONSTRAINT live_copy_transition_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT live_copy_transition_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT live_copy_transition_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'complete'::text, 'retired'::text]))),
    CONSTRAINT live_copy_transition_pkey PRIMARY KEY (route, transition_id),
    CONSTRAINT live_copy_transition_route_module_source_domain_effect_dige_key UNIQUE (route, module, source_domain, effect_digest),
    CONSTRAINT live_copy_transition_route_module_source_domain_effect_key_key UNIQUE (route, module, source_domain, effect_key)
);

CREATE TABLE access.membership_inverse (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    kind text NOT NULL,
    group_id uuid NOT NULL,
    reservation_id uuid NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT membership_inverse_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT membership_inverse_kind_check CHECK ((kind = ANY (ARRAY['organization'::text, 'realm'::text]))),
    CONSTRAINT membership_inverse_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT membership_inverse_pkey PRIMARY KEY (route, account_id, kind, group_id)
);

CREATE VIEW access.membership_inverse_coverage AS
 SELECT route,
    account_id,
    membership_inverse_complete AS complete
   FROM access.account;

CREATE TABLE access.membership_inverse_terminal (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    kind text NOT NULL,
    group_id uuid NOT NULL,
    reservation_id uuid NOT NULL,
    reservation_transaction_id uuid NOT NULL,
    proof_transaction_id uuid NOT NULL,
    transaction_id uuid NOT NULL,
    erasure_row_id uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT membership_inverse_terminal_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT membership_inverse_terminal_kind_check CHECK ((kind = ANY (ARRAY['organization'::text, 'realm'::text]))),
    CONSTRAINT membership_inverse_terminal_pkey PRIMARY KEY (route, account_id, kind, group_id, reservation_id)
);

CREATE TABLE access.operator_fence_page (
    route integer NOT NULL,
    continuation_id uuid NOT NULL,
    page_key text NOT NULL,
    cursor text,
    next_cursor text,
    allowlist jsonb NOT NULL,
    erasure_row_id uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT operator_fence_page_allowlist_check CHECK (access.committed_continuation_entries(allowlist, 0, 101, false)),
    CONSTRAINT operator_fence_page_page_key_check CHECK ((page_key ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT operator_fence_page_pkey PRIMARY KEY (route, continuation_id, page_key)
);

CREATE TABLE access.operator_opening_receipt (
    route integer NOT NULL,
    operator_account_id uuid NOT NULL,
    receipt_id uuid NOT NULL,
    subject_account_id uuid NOT NULL,
    acting_human_id uuid NOT NULL,
    purpose text NOT NULL,
    action text NOT NULL,
    client_id text NOT NULL,
    scopes text[] NOT NULL,
    requested_by text,
    human_authn_epoch bigint NOT NULL,
    human_epoch_floor bigint NOT NULL,
    operator_epoch_floor bigint NOT NULL,
    subject_epoch_floor bigint NOT NULL,
    relation_version bigint NOT NULL,
    reservation_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    consumed_at timestamp with time zone,
    transaction_id uuid NOT NULL,
    consumed_transaction_id uuid,
    credential_purpose text,
    credential_operation_key text,
    credential_effect_reference text,
    credential_effect_digest text,
    erasure_principal_id uuid GENERATED ALWAYS AS (access.erasure_requested_principal(requested_by)) STORED,
    CONSTRAINT credential_binding_closed CHECK ((((credential_purpose IS NULL) AND (credential_operation_key IS NULL) AND (credential_effect_reference IS NULL) AND (credential_effect_digest IS NULL)) OR ((purpose = 'credential-management'::text) AND (credential_purpose IS NOT NULL) AND (credential_purpose = ANY (ARRAY['set-password'::text, 'remove-password'::text, 'add-key'::text, 'remove-key'::text])) AND (credential_operation_key IS NOT NULL) AND (length(credential_operation_key) BETWEEN 1 AND 255) AND (credential_effect_reference IS NOT NULL) AND (length(credential_effect_reference) BETWEEN 1 AND 4096) AND (credential_effect_digest IS NOT NULL) AND (credential_effect_digest ~ '^[a-f0-9]{64}$'::text)))),
    CONSTRAINT operator_opening_receipt_check CHECK ((route = ((get_byte(uuid_send(operator_account_id), 10) * 256) + get_byte(uuid_send(operator_account_id), 11)))),
    CONSTRAINT operator_opening_receipt_check1 CHECK ((expires_at <= (created_at + '00:01:00'::interval))),
    CONSTRAINT operator_opening_receipt_human_authn_epoch_check CHECK ((human_authn_epoch > 0)),
    CONSTRAINT operator_opening_receipt_purpose_check CHECK ((purpose = ANY (ARRAY['session'::text, 'credential-management'::text]))),
    CONSTRAINT operator_opening_receipt_pkey PRIMARY KEY (route, operator_account_id, receipt_id)
);

CREATE TABLE access.operator_relation_slot (
    route integer NOT NULL,
    subject_account_id uuid NOT NULL,
    reservation_id uuid NOT NULL,
    operator_account_id uuid NOT NULL,
    terminal boolean NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT operator_relation_slot_check CHECK ((route = ((get_byte(uuid_send(subject_account_id), 10) * 256) + get_byte(uuid_send(subject_account_id), 11)))),
    CONSTRAINT operator_relation_slot_pkey PRIMARY KEY (route, subject_account_id, reservation_id)
);

CREATE TABLE access.organization_close (
    route integer NOT NULL,
    organization_id uuid NOT NULL,
    receipt_id uuid NOT NULL,
    handle text,
    step integer DEFAULT 0 NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    handle_key text NOT NULL,
    cursor_row_key uuid,
    CONSTRAINT organization_close_check CHECK ((route = ((get_byte(uuid_send(organization_id), 10) * 256) + get_byte(uuid_send(organization_id), 11)))),
    CONSTRAINT organization_close_pkey PRIMARY KEY (route, organization_id)
);

CREATE TABLE access.organization_member (
    route integer NOT NULL,
    organization_id uuid NOT NULL,
    member_account_id uuid NOT NULL,
    role text NOT NULL,
    valid tstzrange NOT NULL,
    transaction_id uuid NOT NULL,
    row_key uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT organization_member_check CHECK ((route = ((get_byte(uuid_send(organization_id), 10) * 256) + get_byte(uuid_send(organization_id), 11)))),
    CONSTRAINT organization_member_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'member'::text]))),
    CONSTRAINT organization_member_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT organization_member_valid_check CHECK ((NOT isempty(valid))),
    CONSTRAINT organization_member_pkey PRIMARY KEY (route, organization_id, member_account_id, valid WITHOUT OVERLAPS)
);

CREATE TABLE access.principal_assignment (
    route integer NOT NULL,
    principal_id uuid NOT NULL,
    request_id uuid NOT NULL,
    assigned_actor_id uuid NOT NULL,
    valid tstzrange NOT NULL,
    transaction_id uuid NOT NULL,
    creator_principal_id uuid,
    issued_valid tstzrange NOT NULL,
    revoked_at timestamp with time zone,
    CONSTRAINT principal_assignment_check CHECK ((route = ((get_byte(uuid_send(principal_id), 10) * 256) + get_byte(uuid_send(principal_id), 11)))),
    CONSTRAINT principal_assignment_check1 CHECK ((creator_principal_id = principal_id)),
    CONSTRAINT principal_assignment_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT principal_assignment_valid_check CHECK ((((revoked_at IS NOT NULL) AND isempty(valid)) OR ((NOT isempty(valid)) AND (lower_inf(valid) OR lower_inc(valid)) AND (NOT upper_inc(valid))))),
    CONSTRAINT principal_assignment_pkey PRIMARY KEY (route, principal_id, request_id)
);

CREATE TABLE access.private_file (
    native_scope text CONSTRAINT private_file_native_scope_check CHECK (native_scope IS NULL OR (kind='local-save' AND native_scope ~ '^[0-9a-f]{64}$')),
    saved_at timestamp with time zone NOT NULL,
    source_device text NOT NULL CHECK (source_device ~ '^[0-9a-f]{12}$'),
    game_version text CHECK (length(game_version) BETWEEN 1 AND 128),
    resumed_at timestamp with time zone,
    trashed boolean DEFAULT false NOT NULL,
    route integer NOT NULL,
    account_id uuid NOT NULL,
    snapshot_id uuid NOT NULL,
    profile_id text NOT NULL,
    kind text NOT NULL,
    world_id text,
    parent_id uuid,
    size_bytes bigint NOT NULL,
    sha256 text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    state text NOT NULL,
    next_chunk integer DEFAULT 0 NOT NULL,
    hash_state bytea,
    generation integer NOT NULL CHECK (generation > 0),
    storage_id uuid NOT NULL DEFAULT gen_random_uuid(),
    CONSTRAINT private_file_check CHECK (((next_chunk >= 0) AND (next_chunk <= ((size_bytes + 524287) / 524288)))),
    CONSTRAINT private_file_check1 CHECK (((world_id IS NOT NULL) = (kind = 'minecraft-world'::text))),
    CONSTRAINT private_file_check2 CHECK ((parent_id IS DISTINCT FROM snapshot_id)),
    CONSTRAINT private_file_check3 CHECK (((state <> 'complete'::text) OR (next_chunk = ((size_bytes + 524287) / 524288)))),
    CONSTRAINT private_file_hash_state_check CHECK ((octet_length(hash_state) = 32)),
    CONSTRAINT private_file_kind_check CHECK ((kind = ANY (ARRAY['vn-save'::text, 'minecraft-world'::text, 'local-save'::text]))),
    CONSTRAINT private_file_profile_id_check CHECK ((profile_id ~ '^[A-Za-z0-9_-]{1,128}$'::text)),
    CONSTRAINT private_file_sha256_check CHECK ((sha256 ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT private_file_size_bytes_check CHECK ((size_bytes BETWEEN 1 AND '2147483648'::bigint)),
    CONSTRAINT private_file_state_check CHECK (state IN ('uploading','complete') OR (state='expiring' AND NOT trashed)),
    CONSTRAINT private_file_world_id_check CHECK ((world_id ~ '^[A-Za-z0-9_-]{1,128}$'::text)),
    CONSTRAINT private_file_pkey PRIMARY KEY (route, account_id, snapshot_id)
);

CREATE UNIQUE INDEX private_file_order ON access.private_file(route,account_id,generation);
CREATE INDEX private_file_active ON access.private_file(route,account_id,generation)
WHERE NOT trashed AND state<>'expiring';
CREATE INDEX private_file_expiry ON access.private_file((route >> 4),COALESCE(resumed_at,created_at),account_id,snapshot_id)
WHERE state IN ('uploading','expiring') AND NOT trashed;

CREATE TABLE access.private_file_chunk (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    snapshot_id uuid NOT NULL,
    chunk_index integer NOT NULL,
    sha256 text NOT NULL,
    object_id uuid NOT NULL UNIQUE,
    CONSTRAINT private_file_chunk_chunk_index_check CHECK ((chunk_index BETWEEN 0 AND 4095)),
    CONSTRAINT private_file_chunk_sha256_check CHECK ((sha256 ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT private_file_chunk_pkey PRIMARY KEY (route, account_id, snapshot_id, chunk_index)
);

CREATE TABLE access.private_file_identity (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    snapshot_id uuid NOT NULL,
    generation integer NOT NULL,
    CONSTRAINT private_file_identity_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT private_file_identity_generation_check CHECK ((generation > 0)),
    CONSTRAINT private_file_identity_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT private_file_identity_pkey PRIMARY KEY (route, account_id, snapshot_id),
    CONSTRAINT private_file_identity_route_account_id_generation_key UNIQUE (route, account_id, generation)
);

CREATE TABLE access.rating_counter_controller (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    effective_at timestamp with time zone NOT NULL,
    controller_id uuid NOT NULL,
    CONSTRAINT rating_counter_controller_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT rating_counter_controller_pkey PRIMARY KEY (route, account_id, effective_at)
);

CREATE TABLE access.realm_erasure_succession (
    route integer NOT NULL,
    resource_id uuid NOT NULL,
    account_id uuid NOT NULL,
    source_route integer NOT NULL,
    source_version integer NOT NULL,
    source_at timestamp with time zone NOT NULL,
    frontier jsonb,
    cursor_role text,
    cursor_kind text,
    cursor_subject_id uuid,
    cursor_subject_role text,
    cursor_interval_key bigint,
    best_account_id uuid,
    best_role text,
    best_valid tstzrange,
    best_interval_key bigint,
    decision_state text,
    decision_operation_id uuid,
    decided_at timestamp with time zone,
    source_ownership_state text,
    source_orphaned_at timestamp with time zone,
    source_claim_eligible_at timestamp with time zone,
    result_orphaned_at timestamp with time zone,
    result_claim_eligible_at timestamp with time zone,
    CONSTRAINT realm_erasure_succession_check CHECK ((route = ((get_byte(uuid_send(resource_id), 10) * 256) + get_byte(uuid_send(resource_id), 11)))),
    CONSTRAINT realm_erasure_succession_check1 CHECK ((source_route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT realm_erasure_succession_check2 CHECK (((decision_state IS NULL) = (decision_operation_id IS NULL))),
    CONSTRAINT realm_erasure_succession_check3 CHECK (((decision_state IS NULL) = (decided_at IS NULL))),
    CONSTRAINT realm_erasure_succession_check4 CHECK (((decision_state IS DISTINCT FROM 'owned'::text) OR (best_account_id IS NOT NULL))),
    CONSTRAINT realm_erasure_succession_check5 CHECK (((decision_state IS DISTINCT FROM 'orphaned'::text) OR (best_account_id IS NULL))),
    CONSTRAINT realm_erasure_succession_decision_state_check CHECK ((decision_state = ANY (ARRAY['owned'::text, 'orphaned'::text]))),
    CONSTRAINT realm_erasure_succession_result_episode CHECK (((source_ownership_state IS NULL) OR ((decision_state IS DISTINCT FROM 'orphaned'::text) AND (result_orphaned_at IS NULL) AND (result_claim_eligible_at IS NULL)) OR ((decision_state = 'orphaned'::text) AND (result_orphaned_at IS NOT NULL) AND (result_claim_eligible_at IS NOT NULL) AND (result_orphaned_at = COALESCE(source_orphaned_at, source_at)) AND (result_claim_eligible_at = (result_orphaned_at + '720:00:00'::interval))))),
    CONSTRAINT realm_erasure_succession_source_episode CHECK (((source_ownership_state IS NULL) OR ((source_ownership_state = 'owned'::text) AND (source_orphaned_at IS NULL) AND (source_claim_eligible_at IS NULL)) OR ((source_ownership_state = 'orphaned'::text) AND (source_orphaned_at IS NOT NULL) AND (source_claim_eligible_at IS NOT NULL) AND (source_claim_eligible_at = (source_orphaned_at + '720:00:00'::interval))))),
    CONSTRAINT realm_erasure_succession_source_ownership_state_check CHECK ((source_ownership_state = ANY (ARRAY['owned'::text, 'orphaned'::text]))),
    CONSTRAINT realm_erasure_succession_source_version_check CHECK ((source_version > 0)),
    CONSTRAINT realm_erasure_succession_pkey PRIMARY KEY (route, resource_id, account_id)
);

CREATE TABLE access.realm_membership_transition (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    realm_id uuid NOT NULL,
    reservation_id uuid NOT NULL,
    generation_id uuid NOT NULL,
    operation_id text NOT NULL,
    hold_transaction_id uuid NOT NULL,
    proof_transaction_id uuid,
    outcome text,
    consumed_transaction_id uuid,
    CONSTRAINT realm_membership_transition_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT realm_membership_transition_check1 CHECK (((proof_transaction_id IS NULL) = (outcome IS NULL))),
    CONSTRAINT realm_membership_transition_check2 CHECK (((proof_transaction_id IS NULL) = (consumed_transaction_id IS NULL))),
    CONSTRAINT realm_membership_transition_operation_id_check CHECK ((length(operation_id) BETWEEN 1 AND 256)),
    CONSTRAINT realm_membership_transition_outcome_check CHECK ((outcome = ANY (ARRAY['published'::text, 'cancelled'::text]))),
    CONSTRAINT realm_membership_transition_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT realm_membership_transition_pkey PRIMARY KEY (route, account_id, generation_id),
    CONSTRAINT realm_membership_transition_route_account_id_realm_id_opera_key UNIQUE (route, account_id, realm_id, operation_id)
);

CREATE TABLE access.resource_denial (
    route integer NOT NULL,
    resource_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    subject_role text DEFAULT ''::text NOT NULL,
    action text NOT NULL,
    reason text NOT NULL,
    valid tstzrange NOT NULL,
    transaction_id uuid NOT NULL,
    erasure_key bigint NOT NULL,
    CONSTRAINT resource_denial_action_check CHECK ((action ~ '^[a-z][a-z0-9_-]*:[a-z][a-z0-9_-]*$'::text)),
    CONSTRAINT resource_denial_check CHECK ((route = ((get_byte(uuid_send(resource_id), 10) * 256) + get_byte(uuid_send(resource_id), 11)))),
    CONSTRAINT resource_denial_reason_check CHECK ((reason = ANY (ARRAY['resource'::text, 'suspension'::text, 'realm_ban'::text]))),
    CONSTRAINT resource_denial_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT resource_denial_subject_role_check CHECK ((subject_role = ANY (ARRAY[''::text, 'owner'::text, 'member'::text]))),
    CONSTRAINT resource_denial_valid_check CHECK (((NOT isempty(valid)) AND (lower_inf(valid) OR lower_inc(valid)) AND (NOT upper_inc(valid)))),
    CONSTRAINT resource_denial_erasure_key_key UNIQUE (erasure_key),
    CONSTRAINT resource_denial_pkey PRIMARY KEY (route, resource_id, subject_id, subject_role, action, reason, valid WITHOUT OVERLAPS)
);

ALTER TABLE access.resource_denial ALTER COLUMN erasure_key ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME access.resource_denial_erasure_key_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE access.resource_denial_source (
    singleton boolean DEFAULT true NOT NULL,
    epoch uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT resource_denial_source_singleton_check CHECK (singleton),
    CONSTRAINT resource_denial_source_pkey PRIMARY KEY (singleton)
);

CREATE TABLE access.resource_denial_version (
    route integer NOT NULL,
    version bigint NOT NULL,
    CONSTRAINT resource_denial_version_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT resource_denial_version_pkey PRIMARY KEY (route)
);

ALTER TABLE access.resource_grant ALTER COLUMN erasure_key ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME access.resource_grant_erasure_key_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE access.resource_initialization (
    route integer NOT NULL,
    resource_id uuid NOT NULL,
    resource_type text NOT NULL,
    creator_id uuid,
    initialized_at timestamp with time zone,
    ballot_role_at timestamp with time zone,
    ballot_role_key bigint,
    ballot_role_transaction uuid,
    ballot_role_revoked boolean DEFAULT false NOT NULL,
    CONSTRAINT initial_subject_ballot_role_shape CHECK ((((ballot_role_key IS NULL) AND (ballot_role_at IS NULL) AND (ballot_role_transaction IS NULL) AND (NOT ballot_role_revoked)) OR ((resource_type = 'semantic.subject'::text) AND (ballot_role_key IS NOT NULL) AND (ballot_role_key > 0) AND (ballot_role_at IS NOT NULL) AND (ballot_role_transaction IS NOT NULL)))),
    CONSTRAINT resource_initialization_attribution_check CHECK (((creator_id IS NULL) = (initialized_at IS NULL))),
    CONSTRAINT resource_initialization_check CHECK ((route = ((get_byte(uuid_send(resource_id), 10) * 256) + get_byte(uuid_send(resource_id), 11)))),
    CONSTRAINT resource_initialization_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT resource_initialization_pkey PRIMARY KEY (route, resource_id)
);

ALTER TABLE access.resource_role_grant ALTER COLUMN erasure_key ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME access.resource_role_grant_erasure_key_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE VIEW access.resource_role_intervals AS
 SELECT resource_role_grant.route,
    resource_role_grant.resource_id,
    resource_role_grant.subject_kind,
    resource_role_grant.subject_id,
    resource_role_grant.subject_role,
    resource_role_grant.grant_role,
    resource_role_grant.valid,
    resource_role_grant.transaction_id,
    resource_role_grant.erasure_key,
    false AS initial_ballot
   FROM access.resource_role_grant
UNION ALL
 SELECT resource_initialization.route,
    resource_initialization.resource_id,
    'active_accounts'::text AS subject_kind,
    '00000000-0000-0000-0000-000000000000'::uuid AS subject_id,
    ''::text AS subject_role,
    'semantic.subject.classification_ballot_standing'::text AS grant_role,
    tstzrange(resource_initialization.ballot_role_at, NULL::timestamp with time zone, '[)'::text) AS valid,
    resource_initialization.ballot_role_transaction AS transaction_id,
    resource_initialization.ballot_role_key AS erasure_key,
    true AS initial_ballot
   FROM access.resource_initialization
  WHERE ((resource_initialization.ballot_role_key IS NOT NULL) AND (NOT resource_initialization.ballot_role_revoked));

ALTER TABLE access.resource_role_provenance ALTER COLUMN occurrence ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME access.resource_role_provenance_occurrence_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE access.standing_parent_installation (
    route integer NOT NULL,
    resource_id uuid NOT NULL,
    actions text[] NOT NULL,
    transaction_id uuid NOT NULL,
    erasure_key bigint NOT NULL,
    CONSTRAINT standing_parent_installation_actions_check CHECK ((cardinality(actions) > 0)),
    CONSTRAINT standing_parent_installation_check CHECK ((route = ((get_byte(uuid_send(resource_id), 10) * 256) + get_byte(uuid_send(resource_id), 11)))),
    CONSTRAINT standing_parent_installation_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT standing_parent_installation_erasure_key_key UNIQUE (erasure_key),
    CONSTRAINT standing_parent_installation_pkey PRIMARY KEY (route, resource_id, actions)
);

ALTER TABLE access.standing_parent_installation ALTER COLUMN erasure_key ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME access.standing_parent_installation_erasure_key_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE access.workflow_approval (
    route integer NOT NULL,
    approval_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    client_id text NOT NULL,
    scopes text[] NOT NULL,
    requested_by text,
    authn_epoch bigint NOT NULL,
    operation_key text NOT NULL,
    operation jsonb NOT NULL,
    digest text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    jwt_expires_at timestamp with time zone NOT NULL,
    transaction_id uuid NOT NULL,
    consumed_at timestamp with time zone,
    consumed_transaction_id uuid,
    erasure_subject_id uuid GENERATED ALWAYS AS ((
CASE (operation ->> 'kind'::text)
    WHEN 'credential'::text THEN (operation ->> 'subjectAccountId'::text)
    WHEN 'membership'::text THEN (operation ->> 'organizationId'::text)
    WHEN 'opening'::text THEN (operation ->> 'subjectAccountId'::text)
    WHEN 'rename'::text THEN (operation ->> 'accountId'::text)
    WHEN 'delete'::text THEN (operation ->> 'accountId'::text)
    WHEN 'revoke'::text THEN (operation ->> 'accountId'::text)
    WHEN 'fence-operator'::text THEN (operation ->> 'accountId'::text)
    ELSE NULL::text
END)::uuid) STORED,
    erasure_operator_id uuid GENERATED ALWAYS AS ((
CASE
    WHEN ((operation ->> 'kind'::text) = ANY (ARRAY['automated'::text, 'opening'::text, 'transfer'::text, 'transfer-acceptance'::text])) THEN (operation ->> 'operatorAccountId'::text)
    ELSE NULL::text
END)::uuid) STORED,
    erasure_member_id uuid GENERATED ALWAYS AS ((
CASE
    WHEN ((operation ->> 'kind'::text) = 'membership'::text) THEN (operation ->> 'memberAccountId'::text)
    ELSE NULL::text
END)::uuid) STORED,
    erasure_previous_operator_id uuid GENERATED ALWAYS AS ((
CASE
    WHEN ((operation ->> 'kind'::text) = ANY (ARRAY['transfer'::text, 'transfer-acceptance'::text])) THEN ((operation -> 'previous'::text) ->> 'operatorAccountId'::text)
    WHEN ((operation ->> 'kind'::text) = 'delete'::text) THEN ((operation -> 'responsibility'::text) ->> 'operatorAccountId'::text)
    ELSE NULL::text
END)::uuid) STORED,
    erasure_previous_subject_id uuid GENERATED ALWAYS AS ((
CASE
    WHEN ((operation ->> 'kind'::text) = ANY (ARRAY['transfer'::text, 'transfer-acceptance'::text])) THEN ((operation -> 'previous'::text) ->> 'subjectAccountId'::text)
    ELSE NULL::text
END)::uuid) STORED,
    erasure_principal_id uuid GENERATED ALWAYS AS (access.erasure_requested_principal(requested_by)) STORED,
    CONSTRAINT credential_expiry CHECK ((((operation ->> 'kind'::text) <> 'credential'::text) OR (expires_at <= (created_at + '00:01:00'::interval)))),
    CONSTRAINT workflow_approval_authn_epoch_check CHECK (((authn_epoch > 0) AND (authn_epoch <= '9007199254740991'::bigint))),
    CONSTRAINT workflow_approval_check CHECK ((route = ((get_byte(uuid_send(approval_id), 10) * 256) + get_byte(uuid_send(approval_id), 11)))),
    CONSTRAINT workflow_approval_check1 CHECK ((route = ((get_byte(uuid_send(actor_id), 10) * 256) + get_byte(uuid_send(actor_id), 11)))),
    CONSTRAINT workflow_approval_check2 CHECK (((expires_at > created_at) AND (expires_at <= (created_at + '00:05:00'::interval)) AND (expires_at <= jwt_expires_at))),
    CONSTRAINT workflow_approval_client_id_check CHECK ((length(client_id) BETWEEN 1 AND 1024)),
    CONSTRAINT workflow_approval_digest_check CHECK ((digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT workflow_approval_operation_check CHECK (((jsonb_typeof(operation) = 'object'::text) AND (octet_length((operation)::text) <=
CASE
    WHEN ((operation ->> 'kind'::text) = 'client-reduction'::text) THEN 71167
    ELSE 16384
END))),
    CONSTRAINT workflow_approval_operation_key_check CHECK ((length(operation_key) BETWEEN 1 AND 255)),
    CONSTRAINT workflow_approval_requested_by_check CHECK ((length(requested_by) <= 100)),
    CONSTRAINT workflow_approval_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT workflow_approval_scopes_check CHECK (((cardinality(scopes) <= 512) AND (octet_length(array_to_string(scopes, ' '::text)) <= 66047))),
    CONSTRAINT workflow_approval_pkey PRIMARY KEY (route, approval_id)
);

CREATE UNLOGGED TABLE access.write_rate_chunk (
    route integer NOT NULL,
    identity_digest text NOT NULL,
    operation_id uuid NOT NULL,
    chunk_index bigint NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    account_id uuid,
    CONSTRAINT write_rate_chunk_chunk_index_check CHECK ((chunk_index BETWEEN 0 AND '9007199254740991'::bigint)),
    CONSTRAINT write_rate_chunk_expires_at_check CHECK (isfinite(expires_at)),
    CONSTRAINT write_rate_chunk_identity_digest_check CHECK ((identity_digest ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT write_rate_chunk_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT write_rate_chunk_pkey PRIMARY KEY (route, identity_digest, operation_id, chunk_index)
);

CREATE UNLOGGED TABLE access.write_rate_counter (
    identity_digest text NOT NULL,
    family text NOT NULL,
    count integer NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    route integer NOT NULL,
    account_id uuid,
    CONSTRAINT write_rate_counter_count_check CHECK ((count >= 0)),
    CONSTRAINT write_rate_counter_expires_at_check CHECK (isfinite(expires_at)),
    CONSTRAINT write_rate_counter_family_check CHECK ((family ~ '^[a-z][a-z0-9_.:-]{0,63}$'::text)),
    CONSTRAINT write_rate_counter_identity_digest_check CHECK ((identity_digest ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT write_rate_counter_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT write_rate_counter_pkey PRIMARY KEY (route, identity_digest, family)
);

-- Indexes
CREATE INDEX account_active_pages ON access.account (route, account_id) WHERE ((state = 'active'::text) AND (NOT authn_fenced));

CREATE INDEX account_agent_pages ON access.account (route, account_id) WHERE ((state = 'active'::text) AND (NOT authn_fenced) AND (handle IS NOT NULL));

CREATE INDEX account_discovery_claim_intent_account ON access.account_discovery_claim_intent (account_id, route);

CREATE INDEX account_discovery_intent_account ON access.account_discovery_intent (account_id, route);

CREATE INDEX account_discovery_population_invalid ON access.account_discovery_population (partition_no) WHERE ((revision <= 0) OR (claim_revision <= 0));

CREATE INDEX account_discovery_population_transaction ON access.account_discovery_population (last_discovery_transaction) WHERE (last_discovery_transaction IS NOT NULL);

CREATE UNIQUE INDEX agent_identity_decision_original ON access.agent_verification_request (route, account_id, decision_receipt_id) WHERE (decision_receipt_id IS NOT NULL);

CREATE INDEX agent_verification_account_latest_idx ON access.agent_verification_request (route, account_id, created_at DESC, request_id DESC);

CREATE UNIQUE INDEX agent_verification_active_account_idx ON access.agent_verification_request (route, account_id) WHERE (state = ANY (ARRAY['pending'::text, 'approving'::text]));

CREATE UNIQUE INDEX agent_verification_approving_self ON access.agent_verification_request (route, catalogue_subject_id)
    WHERE relationship = 'self' AND state = 'approving';

CREATE INDEX agent_verification_pending_page_idx ON access.agent_verification_request (route, created_at, request_id) WHERE (state = 'pending'::text);

CREATE INDEX auth_erasure_bootstrap ON access.erasure (route, account_id) WHERE (NOT auth_obligation_indexed);

CREATE INDEX auth_erasure_original_floor ON access.lifecycle_fence_receipt (route, account_id, kind) INCLUDE (receipt_id, minimum_authn_epoch, transaction_id) WHERE (kind = 'tombstone'::text);

CREATE INDEX auth_erasure_pending ON access.auth_erasure_obligation (partition_no, ordinal) WHERE (minimum_authn_epoch IS NULL);

CREATE UNIQUE INDEX committed_continuation_auth_source ON access.committed_continuation (route, account_id, barrier_receipt_id) WHERE (allowlist @> '[{"step": "erase-auth-owner"}]'::jsonb);

CREATE UNIQUE INDEX committed_continuation_barrier ON access.committed_continuation (route, account_id, barrier_receipt_id);

CREATE UNIQUE INDEX committed_continuation_completion_erasure_row ON access.committed_continuation_completion (route, erasure_row_id);

CREATE UNIQUE INDEX committed_continuation_entry_erasure_row ON access.committed_continuation_entry (route, erasure_row_id);

CREATE UNIQUE INDEX committed_continuation_erasure_row ON access.committed_continuation (route, erasure_row_id);

CREATE INDEX committed_continuation_operator_latest ON access.committed_continuation (route, account_id, minimum_authn_epoch DESC) WHERE (allowlist @> '[{"step": "operator-responsibility-page"}]'::jsonb);

CREATE INDEX current_action_grant_due_work ON access.current_action_grant_due (due_at, interval_key);

CREATE INDEX current_resource_role_due_source ON access.current_resource_role_due (route, interval_key);

CREATE INDEX current_resource_role_due_subject ON access.current_resource_role_due (subject_kind, subject_id, subject_role, grant_role, due_at, interval_key);

CREATE INDEX current_resource_role_due_work ON access.current_resource_role_due (due_at, route, resource_id, interval_key);

CREATE INDEX current_resource_role_key_source ON access.current_resource_role_key (route, interval_key);

CREATE INDEX current_resource_role_key_subject ON access.current_resource_role_key (subject_kind, subject_id, subject_role, grant_role, route, resource_id, interval_key);

CREATE INDEX erasure_account_account_id ON access.account (account_id, route);

CREATE INDEX erasure_account_controller_id ON access.account (controller_id, route, account_id);

CREATE INDEX erasure_account_operator_account_id ON access.account (operator_account_id, route, account_id);

CREATE INDEX erasure_account_preferences_account_id ON access.account_preferences (account_id, route);

CREATE INDEX erasure_agent_identity_intent_account_id ON access.agent_identity_intent (account_id, route, direction, receipt_id);

CREATE INDEX erasure_agent_identity_intent_decided_by ON access.agent_identity_intent (decided_by, route, account_id, direction, receipt_id);

CREATE INDEX erasure_agent_identity_intent_requested_by ON access.agent_identity_intent (requested_by, route, account_id, direction, receipt_id);

CREATE INDEX erasure_agent_identity_technical_role_account ON access.agent_identity_technical_role (role_account_id, route, account_id, direction, receipt_id);

CREATE INDEX erasure_agent_identity_technical_role_owner ON access.agent_identity_technical_role (account_id, route, direction, receipt_id, role_account_id);

CREATE INDEX erasure_agent_identity_technical_source_account ON access.agent_identity_technical_source (account_id, route, direction, receipt_id);

CREATE INDEX erasure_agent_page_account_id ON access.agent_page (account_id, route, subject_id);

CREATE INDEX erasure_agent_verification_request_account_id ON access.agent_verification_request (account_id, route, request_id);

CREATE INDEX erasure_agent_verification_request_decided_by ON access.agent_verification_request (decided_by, route, request_id);

CREATE INDEX erasure_agent_verification_request_requested_by ON access.agent_verification_request (requested_by, route, request_id);

CREATE INDEX erasure_committed_continuation_account_id ON access.committed_continuation (account_id, route, continuation_id);

CREATE INDEX erasure_committed_continuation_prior_operator_account_id ON access.committed_continuation (prior_operator_account_id, route, continuation_id);

CREATE INDEX erasure_continuation_barrier ON access.committed_continuation (route, account_id, barrier_receipt_id);

CREATE INDEX erasure_continuation_reservation ON access.committed_continuation (route, account_id, prior_reservation_id, prior_operator_account_id);

CREATE INDEX erasure_credential_floor_receipt_account_id ON access.credential_floor_receipt (account_id, route, opening_receipt_id);

CREATE INDEX erasure_erasure_account_id ON access.erasure (account_id, route);

CREATE INDEX erasure_erasure_acknowledgement_account_id ON access.erasure_acknowledgement (account_id, route, participant);

CREATE INDEX erasure_governance_bootstrap_account_id ON access.governance_bootstrap (account_id, route, resource_id);

CREATE INDEX erasure_governance_reach_actor_account_id ON access.governance_reach (actor_account_id, route, transaction_id, action, resource_id);

CREATE INDEX erasure_governance_reach_resource_id ON access.governance_reach (resource_id, route, transaction_id, action);

CREATE INDEX erasure_handle_claim_account_id ON access.handle_claim (account_id, route, normalized_handle);

CREATE INDEX erasure_handle_unfinished ON access.lifecycle_handle_operation (account_id, route, operation_id) WHERE (state = 'published'::text);

CREATE INDEX erasure_late_item_by_locator ON access.erasure_late_item (route, participant, locator) WHERE (resolved_at IS NULL);

CREATE INDEX erasure_late_item_open ON access.erasure_late_item (route, account_id, participant) WHERE (resolved_at IS NULL);

CREATE INDEX erasure_lifecycle_coordination_account_id ON access.lifecycle_coordination (account_id, route, reservation_id);

CREATE INDEX erasure_lifecycle_coordination_related_account_id ON access.lifecycle_coordination (related_account_id, route, account_id, reservation_id);

CREATE INDEX erasure_lifecycle_fence_receipt_account_id ON access.lifecycle_fence_receipt (account_id, route, receipt_id);

CREATE INDEX erasure_lifecycle_fence_receipt_operator_account_id ON access.lifecycle_fence_receipt (operator_account_id, route, account_id, receipt_id);

CREATE INDEX erasure_lifecycle_fence_receipt_prior_operator_account_id ON access.lifecycle_fence_receipt (prior_operator_account_id, route, account_id, receipt_id);

CREATE INDEX erasure_lifecycle_handle_effect_account_id ON access.lifecycle_handle_effect (account_id, route, normalized_handle, reservation_id, operation_id, effect);

CREATE INDEX erasure_lifecycle_handle_operation_account_id ON access.lifecycle_handle_operation (account_id, route, operation_id);

CREATE INDEX erasure_lifecycle_membership_slot_member_account_id ON access.lifecycle_membership_slot (member_account_id, route, organization_id, reservation_id);

CREATE INDEX erasure_lifecycle_membership_slot_organization_id ON access.lifecycle_membership_slot (organization_id, route, member_account_id, reservation_id);

CREATE INDEX erasure_lifecycle_registration_expiry_account_id ON access.lifecycle_registration_expiry (account_id, route, reservation_id);

CREATE INDEX erasure_locator_work_open ON access.erasure_locator_work (opened_at) WHERE ((state <> 'done'::text) AND (state <> 'resolved'::text));

CREATE INDEX erasure_member_id_approval ON access.workflow_approval (erasure_member_id, route, approval_id);

CREATE INDEX erasure_membership_inverse_account_id ON access.membership_inverse (account_id, route, kind, group_id);

CREATE INDEX erasure_membership_inverse_group_id ON access.membership_inverse (group_id, route, account_id, kind);

CREATE INDEX erasure_membership_inverse_terminal_account_id ON access.membership_inverse_terminal (account_id, route, kind, group_id, reservation_id);

CREATE INDEX erasure_membership_inverse_terminal_group_id ON access.membership_inverse_terminal (group_id, route, account_id, kind, reservation_id);

CREATE INDEX erasure_opening_principal ON access.operator_opening_receipt (erasure_principal_id, route, operator_account_id, receipt_id);

CREATE INDEX erasure_operator_id_approval ON access.workflow_approval (erasure_operator_id, route, approval_id);

CREATE INDEX erasure_operator_opening_receipt_acting_human_id ON access.operator_opening_receipt (acting_human_id, route, operator_account_id, receipt_id);

CREATE INDEX erasure_operator_opening_receipt_operator_account_id ON access.operator_opening_receipt (operator_account_id, route, receipt_id);

CREATE INDEX erasure_operator_opening_receipt_subject_account_id ON access.operator_opening_receipt (subject_account_id, route, operator_account_id, receipt_id);

CREATE INDEX erasure_operator_relation_slot_operator_account_id ON access.operator_relation_slot (operator_account_id, route, subject_account_id, reservation_id);

CREATE INDEX erasure_operator_relation_slot_subject_account_id ON access.operator_relation_slot (subject_account_id, route, reservation_id);

CREATE INDEX erasure_organization_close_organization_id ON access.organization_close (organization_id, route);

CREATE INDEX erasure_organization_member_member_account_id ON access.organization_member (member_account_id, route, organization_id, valid);

CREATE INDEX erasure_organization_member_organization_id ON access.organization_member (organization_id, route, member_account_id, valid);

CREATE INDEX erasure_previous_operator_id_approval ON access.workflow_approval (erasure_previous_operator_id, route, approval_id);

CREATE INDEX erasure_previous_subject_id_approval ON access.workflow_approval (erasure_previous_subject_id, route, approval_id);

CREATE INDEX erasure_principal_assignment_assigned_actor_id ON access.principal_assignment (assigned_actor_id, route, principal_id, request_id);

CREATE INDEX erasure_principal_assignment_creator_principal_id ON access.principal_assignment (creator_principal_id, route, principal_id, request_id);

CREATE INDEX erasure_principal_assignment_principal_id ON access.principal_assignment (principal_id, route, request_id);

CREATE INDEX erasure_principal_id_approval ON access.workflow_approval (erasure_principal_id, route, approval_id);

CREATE INDEX erasure_rating_counter_controller_account_id ON access.rating_counter_controller (account_id, route, effective_at);

CREATE INDEX erasure_rating_counter_controller_controller_id ON access.rating_counter_controller (controller_id, route, account_id, effective_at);

CREATE INDEX erasure_resource_denial_resource_id ON access.resource_denial (resource_id, route, erasure_key);

CREATE INDEX erasure_resource_denial_subject_id ON access.resource_denial (subject_id, route, erasure_key);

CREATE INDEX erasure_resource_grant_resource_id ON access.resource_grant (resource_id, route, erasure_key);

CREATE INDEX erasure_resource_grant_subject_id ON access.resource_grant (subject_id, route, erasure_key) WHERE (subject_kind = 'identity'::text);

CREATE INDEX erasure_resource_initialization_creator_id ON access.resource_initialization (creator_id, route, resource_id);

CREATE INDEX erasure_resource_role_grant_resource_id ON access.resource_role_grant (resource_id, route, erasure_key);

CREATE INDEX erasure_resource_role_grant_subject_id ON access.resource_role_grant (subject_id, route, erasure_key) WHERE (subject_kind = 'identity'::text);

CREATE INDEX erasure_standing_parent_installation_resource_id ON access.standing_parent_installation (resource_id, route, erasure_key);

CREATE INDEX erasure_subject_id_approval ON access.workflow_approval (erasure_subject_id, route, approval_id);

CREATE INDEX erasure_workflow_approval_actor_id ON access.workflow_approval (actor_id, route, approval_id);

CREATE INDEX erasure_write_rate_chunk_account ON access.write_rate_chunk (account_id, route, identity_digest, operation_id, chunk_index);

CREATE INDEX erasure_write_rate_counter_account ON access.write_rate_counter (account_id, route, identity_digest, family);

CREATE UNIQUE INDEX initial_subject_ballot_role_key ON access.resource_initialization (ballot_role_key) WHERE (ballot_role_key IS NOT NULL);

CREATE INDEX lifecycle_coordination_purpose_page ON access.lifecycle_coordination (route, account_id, purpose, reservation_id);

CREATE UNIQUE INDEX lifecycle_membership_live ON access.lifecycle_membership_slot (route, organization_id, member_account_id) WHERE (NOT terminal);

CREATE INDEX live_copy_business_inventory_account ON access.live_copy_business_inventory (account_id, route, kind, locator);

CREATE UNIQUE INDEX live_copy_gate_applying ON access.live_copy_gate (route, applying_transaction) WHERE (outcome = 'applying'::text);

CREATE INDEX live_copy_hold_pending ON access.live_copy_hold (route, account_id, reservation_id) WHERE (result_id IS NULL);

CREATE INDEX live_copy_inventory_account ON access.live_copy_inventory (account_id, route, item, source_domain, transition_id);

CREATE INDEX live_copy_order_pending ON access.live_copy_transition (route, ((effect_key ->> 'orderId'::text))) WHERE ((module = 'commerce.creator-sale'::text) AND (state = 'pending'::text));

CREATE INDEX live_copy_transition_pending ON access.live_copy_transition (route, next_run, transition_id) WHERE (state = 'pending'::text);

CREATE UNIQUE INDEX operator_fence_page_erasure_row ON access.operator_fence_page (route, erasure_row_id);

CREATE INDEX organization_member_change ON access.organization_member (route, organization_id, member_account_id, transaction_id);

CREATE INDEX organization_member_cleanup ON access.organization_member (route, organization_id, member_account_id, valid);

CREATE INDEX organization_member_next_role ON access.organization_member (route, organization_id, member_account_id, role, lower(valid)) WHERE (NOT lower_inf(valid));

CREATE INDEX organization_member_owner_probe ON access.organization_member USING gist (route, organization_id, valid) WHERE (role = 'owner'::text);

CREATE UNIQUE INDEX organization_member_row_key ON access.organization_member (route, organization_id, row_key);

CREATE INDEX principal_assignment_speakers ON access.principal_assignment (route, principal_id, assigned_actor_id, COALESCE(lower(valid), '-infinity'::timestamp with time zone)) INCLUDE (valid) WHERE (revoked_at IS NULL);

CREATE INDEX realm_claim_current_owner ON access.resource_role_grant USING gist (route, resource_id, valid) WHERE ((subject_kind = 'identity'::text) AND (subject_role = ''::text) AND (grant_role = 'community.realm.owner'::text));

CREATE INDEX realm_erasure_succession_account ON access.realm_erasure_succession (account_id, route, resource_id);

CREATE INDEX realm_erasure_succession_candidate ON access.realm_erasure_succession (best_account_id, route, resource_id, account_id) WHERE (best_account_id IS NOT NULL);

CREATE INDEX realm_erasure_succession_cursor ON access.realm_erasure_succession (cursor_subject_id, route, resource_id, account_id) WHERE (cursor_subject_id IS NOT NULL);

CREATE UNIQUE INDEX realm_membership_transition_open ON access.realm_membership_transition (route, account_id, realm_id) WHERE (proof_transaction_id IS NULL);

CREATE INDEX realm_owner_continuity ON access.resource_role_grant USING gist (route, resource_id, valid) INCLUDE (subject_id) WHERE ((subject_kind = 'identity'::text) AND (subject_role = ''::text) AND (grant_role = 'community.realm.owner'::text) AND upper_inf(valid));

CREATE UNIQUE INDEX resource_denial_open ON access.resource_denial (route, resource_id, subject_id, subject_role, action, reason) WHERE upper_inf(valid);

CREATE INDEX resource_denial_permission ON access.resource_denial USING gist (route, resource_id, action, subject_id, subject_role, valid);

CREATE INDEX resource_denial_subject_end ON access.resource_denial (subject_id, subject_role, action, upper(valid)) WHERE (upper(valid) IS NOT NULL);

CREATE INDEX resource_denial_subject_start ON access.resource_denial (subject_id, subject_role, action, lower(valid)) WHERE (lower(valid) IS NOT NULL);

CREATE INDEX resource_grant_pkey_lookup ON access.resource_grant (subject_kind, subject_id, subject_role, action, valid) INCLUDE (route, resource_id) WHERE ((route = 0) AND (resource_id = '00000000-0000-8000-8000-000000000000'::uuid));

CREATE INDEX resource_grant_point_lookup ON access.resource_grant (route, resource_id, subject_kind, subject_id, subject_role, action, valid);

CREATE UNIQUE INDEX resource_role_grant_open ON access.resource_role_grant (route, resource_id, subject_kind, subject_id, subject_role, grant_role) WHERE upper_inf(valid);

CREATE INDEX resource_role_grant_point_lookup ON access.resource_role_grant (route, resource_id, subject_kind, subject_id, subject_role, grant_role, valid);

CREATE INDEX resource_role_grant_predecessor ON access.resource_role_grant (route, resource_id, subject_kind, subject_id, subject_role, grant_role, COALESCE(lower(valid), '-infinity'::timestamp with time zone)) INCLUDE (valid);

CREATE INDEX resource_role_provenance_account ON access.resource_role_provenance (route, account_id, occurrence);

CREATE INDEX resource_role_provenance_delivery ON access.resource_role_provenance (route, occurrence) WHERE (delivery = 'pending'::text);

CREATE INDEX workflow_approval_expiry ON access.workflow_approval (route, expires_at, approval_id);

CREATE INDEX write_rate_chunk_expiry ON access.write_rate_chunk (route, expires_at, identity_digest, operation_id, chunk_index);

CREATE INDEX write_rate_counter_expiry ON access.write_rate_counter (route, expires_at, identity_digest, family);

-- Initial state
INSERT INTO access.account_discovery_population (partition_no, population, revision, claim_revision)
SELECT home, 0, nextval('access.account_discovery_revision'), nextval('access.account_discovery_revision')
FROM generate_series(0, 4095) AS home;

INSERT INTO access.current_action_grant_install (cut, installed_at) VALUES (0, now());
INSERT INTO access.current_resource_role_install (cut, initialized_at) VALUES (0, now());
INSERT INTO access.current_resource_role_subject_install (cut, initialized_at, complete) VALUES (0, now(), true);
INSERT INTO access.resource_denial_source DEFAULT VALUES;
INSERT INTO access.erasure_native_coverage (name, covered) VALUES ('rate-account-binding', true);

INSERT INTO access.live_copy_domain (partition_no, node, epoch, admitted_position, state)
SELECT partition_no, node, epoch, position, CASE WHEN write_state = 'active' THEN 'active' ELSE 'isolated' END
FROM core.partition;

INSERT INTO access.live_copy_bootstrap (
    partition_no, after_route, after_subject, after_collection, sales_after_route, sales_after_creator,
    sales_after_order, work_after_route, work_after_order
)
SELECT partition_no, partition_no * 16, start_id, start_id, partition_no * 16, start_id, start_id,
       partition_no * 16, start_id
FROM core.partition CROSS JOIN (VALUES ('00000000-0000-0000-0000-000000000000'::uuid)) AS initial(start_id);

-- Triggers
CREATE TRIGGER account_creation_time BEFORE UPDATE ON access.account
    FOR EACH ROW EXECUTE FUNCTION access.guard_account_creation_time();

CREATE TRIGGER account_discovery_preferences AFTER INSERT OR DELETE OR UPDATE ON access.account_preferences
    FOR EACH ROW EXECUTE FUNCTION access.account_discovery_preferences();

CREATE TRIGGER account_identity BEFORE UPDATE ON access.account
    FOR EACH ROW EXECUTE FUNCTION access.guard_account_identity();

CREATE TRIGGER account_membership_inverse BEFORE INSERT ON access.account
    FOR EACH ROW EXECUTE FUNCTION access.initialize_membership_inverse();

CREATE TRIGGER account_public_change BEFORE INSERT OR UPDATE ON access.account
    FOR EACH ROW EXECUTE FUNCTION access.record_public_account_change();

CREATE TRIGGER account_publication_authority AFTER INSERT OR DELETE OR UPDATE OF state, minimum_authn_epoch, authn_fenced ON access.account
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE CONSTRAINT TRIGGER agent_identity_intent_native_commit AFTER INSERT ON access.agent_identity_intent DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION access.validate_agent_identity_intent();

CREATE TRIGGER assignment_identity BEFORE INSERT OR UPDATE ON access.principal_assignment
    FOR EACH ROW EXECUTE FUNCTION access.guard_assignment_identity();

CREATE TRIGGER auth_erasure_cut_guard BEFORE DELETE OR UPDATE ON access.auth_erasure_cut
    FOR EACH ROW EXECUTE FUNCTION access.auth_erasure_cut_guard();

CREATE TRIGGER auth_erasure_cut_partition_immutable BEFORE DELETE OR UPDATE ON access.auth_erasure_cut_partition
    FOR EACH ROW EXECUTE FUNCTION access.auth_erasure_immutable();

CREATE TRIGGER auth_erasure_index_guard BEFORE INSERT OR UPDATE ON access.erasure
    FOR EACH ROW EXECUTE FUNCTION access.auth_erasure_index_guard();

CREATE TRIGGER auth_erasure_live_enrollment AFTER INSERT ON access.auth_erasure_obligation
    FOR EACH ROW EXECUTE FUNCTION access.enroll_auth_erasure_live();

CREATE TRIGGER auth_erasure_live_partition_guard BEFORE INSERT OR DELETE OR UPDATE ON access.auth_erasure_live_partition
    FOR EACH ROW EXECUTE FUNCTION access.auth_erasure_live_partition_guard();

CREATE TRIGGER auth_erasure_live_receiver_immutable BEFORE DELETE OR UPDATE ON access.auth_erasure_live_receiver
    FOR EACH ROW EXECUTE FUNCTION access.auth_erasure_immutable();

CREATE TRIGGER auth_erasure_live_subscription_guard BEFORE INSERT ON access.auth_erasure_live_subscription
    FOR EACH ROW EXECUTE FUNCTION access.auth_erasure_live_subscription_guard();

CREATE TRIGGER auth_erasure_live_subscription_immutable BEFORE DELETE OR UPDATE ON access.auth_erasure_live_subscription
    FOR EACH ROW EXECUTE FUNCTION access.auth_erasure_immutable();

CREATE TRIGGER auth_erasure_obligation_immutable BEFORE DELETE OR UPDATE ON access.auth_erasure_obligation
    FOR EACH ROW EXECUTE FUNCTION access.auth_erasure_immutable();

CREATE CONSTRAINT TRIGGER auth_erasure_producer AFTER INSERT ON access.erasure DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION access.auth_erasure_producer();

CREATE TRIGGER auth_erasure_source_guard BEFORE DELETE OR UPDATE ON access.auth_erasure_source
    FOR EACH ROW EXECUTE FUNCTION access.auth_erasure_source_guard();

CREATE TRIGGER auth_history_proof_immutable BEFORE DELETE OR UPDATE ON access.auth_history_proof
    FOR EACH ROW EXECUTE FUNCTION access.committed_continuation_completion_immutable();

CREATE TRIGGER auth_receiving_closure_immutable BEFORE DELETE OR UPDATE ON access.auth_receiving_closure
    FOR EACH ROW EXECUTE FUNCTION access.auth_erasure_immutable();

CREATE TRIGGER auth_receiving_closure_insert_guard BEFORE INSERT ON access.auth_receiving_closure
    FOR EACH ROW EXECUTE FUNCTION access.auth_receiving_closure_insert_guard();

CREATE TRIGGER auth_receiving_control_guard BEFORE INSERT OR DELETE OR UPDATE ON access.auth_receiving_control
    FOR EACH ROW EXECUTE FUNCTION access.auth_receiving_control_guard();

CREATE TRIGGER auth_receiving_control_source_guard BEFORE INSERT ON access.auth_receiving_control
    FOR EACH ROW EXECUTE FUNCTION access.auth_receiving_control_source_guard();

CREATE TRIGGER auth_receiving_obligation_guard BEFORE INSERT OR DELETE OR UPDATE ON access.auth_receiving_obligation
    FOR EACH ROW EXECUTE FUNCTION access.auth_receiving_obligation_guard();

CREATE TRIGGER auth_receiving_obligation_root_guard BEFORE INSERT ON access.auth_receiving_obligation
    FOR EACH ROW EXECUTE FUNCTION access.auth_receiving_obligation_root_guard();

CREATE TRIGGER auth_receiving_witness BEFORE DELETE ON access.lifecycle_fence_receipt
    FOR EACH ROW EXECUTE FUNCTION access.guard_auth_receiving_witness();

CREATE TRIGGER committed_continuation_completion_immutable BEFORE DELETE OR UPDATE ON access.committed_continuation_completion
    FOR EACH ROW EXECUTE FUNCTION access.committed_continuation_completion_immutable();

CREATE TRIGGER committed_continuation_entry_immutable BEFORE DELETE OR UPDATE ON access.committed_continuation_entry
    FOR EACH ROW EXECUTE FUNCTION access.committed_continuation_completion_immutable();

CREATE TRIGGER committed_continuation_immutable BEFORE UPDATE ON access.committed_continuation
    FOR EACH ROW EXECUTE FUNCTION access.committed_continuation_immutable();

CREATE TRIGGER current_action_grant_reset AFTER TRUNCATE ON access.resource_grant
    FOR EACH STATEMENT EXECUTE FUNCTION access.reset_current_action_grants();

CREATE TRIGGER current_action_grant_writer AFTER INSERT OR DELETE OR UPDATE ON access.resource_grant
    FOR EACH ROW EXECUTE FUNCTION access.capture_current_action_grant();

CREATE TRIGGER current_resource_role_subject_reset AFTER TRUNCATE ON access.resource_role_grant
    FOR EACH STATEMENT EXECUTE FUNCTION access.reset_current_resource_role_subjects();

CREATE TRIGGER current_resource_role_writer AFTER INSERT OR DELETE OR UPDATE ON access.resource_role_grant
    FOR EACH ROW EXECUTE FUNCTION access.capture_current_resource_role();

CREATE TRIGGER discovery_home_membership AFTER INSERT OR DELETE OR UPDATE OF partition_no ON access.account_discovery_population
    FOR EACH ROW EXECUTE FUNCTION access.track_discovery_home();

CREATE TRIGGER discovery_home_truncated AFTER TRUNCATE ON access.account_discovery_population
    FOR EACH STATEMENT EXECUTE FUNCTION access.track_discovery_home();

CREATE TRIGGER erasure_acknowledgement_guard BEFORE DELETE OR UPDATE ON access.erasure_acknowledgement
    FOR EACH ROW EXECUTE FUNCTION access.guard_erasure_acknowledgement();

CREATE TRIGGER erasure_guard BEFORE DELETE OR UPDATE ON access.erasure
    FOR EACH ROW EXECUTE FUNCTION access.guard_erasure();

CREATE TRIGGER erasure_publication_authority AFTER INSERT OR DELETE OR UPDATE OF version, at, completed_at ON access.erasure
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER explicit_subject_ballot_role_guard BEFORE INSERT OR UPDATE ON access.resource_role_grant FOR EACH ROW WHEN (((new.subject_kind = 'active_accounts'::text) AND (new.grant_role = 'semantic.subject.classification_ballot_standing'::text))) EXECUTE FUNCTION access.guard_explicit_subject_ballot_role();

CREATE TRIGGER guard_retired_handle BEFORE INSERT OR DELETE OR UPDATE ON access.handle_claim
    FOR EACH ROW EXECUTE FUNCTION access.guard_retired_handle();

CREATE TRIGGER history_auth_changed AFTER INSERT ON access.auth_history_proof
    FOR EACH ROW EXECUTE FUNCTION core.history_auth_changed();

CREATE TRIGGER identity_technical_role_immutable BEFORE DELETE OR UPDATE ON access.agent_identity_technical_role
    FOR EACH ROW EXECUTE FUNCTION access.guard_identity_technical_source();

CREATE TRIGGER identity_technical_role_no_truncate BEFORE TRUNCATE ON access.agent_identity_technical_role
    FOR EACH STATEMENT EXECUTE FUNCTION access.guard_identity_technical_source();

CREATE TRIGGER identity_technical_source_immutable BEFORE DELETE OR UPDATE ON access.agent_identity_technical_source
    FOR EACH ROW EXECUTE FUNCTION access.guard_identity_technical_source();

CREATE CONSTRAINT TRIGGER identity_technical_source_native_commit AFTER INSERT ON access.agent_identity_technical_source DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION access.validate_identity_technical_source();

CREATE TRIGGER identity_technical_source_no_truncate BEFORE TRUNCATE ON access.agent_identity_technical_source
    FOR EACH STATEMENT EXECUTE FUNCTION access.guard_identity_technical_source();

CREATE TRIGGER initial_subject_ballot_role_capture AFTER INSERT OR DELETE OR UPDATE OF route, resource_id, ballot_role_at, ballot_role_key, ballot_role_transaction, ballot_role_revoked ON access.resource_initialization
    FOR EACH ROW EXECUTE FUNCTION access.capture_initial_subject_ballot_role();

CREATE TRIGGER initial_subject_ballot_role_guard BEFORE INSERT ON access.resource_initialization FOR EACH ROW WHEN ((new.ballot_role_key IS NOT NULL)) EXECUTE FUNCTION access.guard_initial_subject_ballot_role();

CREATE TRIGGER lifecycle_membership_terminal_guard BEFORE DELETE OR UPDATE ON access.lifecycle_membership_slot FOR EACH ROW WHEN (old.terminal) EXECUTE FUNCTION access.guard_membership_terminal();

CREATE TRIGGER lifecycle_responsibility BEFORE UPDATE ON access.account
    FOR EACH ROW EXECUTE FUNCTION access.guard_lifecycle_responsibility();

CREATE TRIGGER live_copy_account_delete_guard BEFORE DELETE ON access.account
    FOR EACH ROW EXECUTE FUNCTION access.live_copy_account_delete_guard();

CREATE TRIGGER live_copy_business_inventory_guard BEFORE INSERT ON access.live_copy_business_inventory
    FOR EACH ROW EXECUTE FUNCTION access.guard_live_copy_inventory();

CREATE TRIGGER live_copy_coordination_guard BEFORE INSERT OR DELETE OR UPDATE ON access.lifecycle_coordination
    FOR EACH ROW EXECUTE FUNCTION access.live_copy_coordination_guard();

CREATE TRIGGER live_copy_domain_guard BEFORE INSERT OR DELETE OR UPDATE ON access.live_copy_domain
    FOR EACH ROW EXECUTE FUNCTION access.preserve_live_copy_domain();

CREATE CONSTRAINT TRIGGER live_copy_gate_commit AFTER INSERT OR UPDATE ON access.live_copy_gate DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION access.live_copy_gate_commit();

CREATE TRIGGER live_copy_gate_guard BEFORE DELETE OR UPDATE ON access.live_copy_gate
    FOR EACH ROW EXECUTE FUNCTION access.guard_live_copy_gate();

CREATE TRIGGER live_copy_hold_guard BEFORE INSERT OR DELETE OR UPDATE ON access.live_copy_hold
    FOR EACH ROW EXECUTE FUNCTION access.guard_live_copy_hold();

CREATE TRIGGER live_copy_inventory_guard BEFORE INSERT ON access.live_copy_inventory
    FOR EACH ROW EXECUTE FUNCTION access.guard_live_copy_inventory();

CREATE TRIGGER live_copy_role_gate_guard BEFORE DELETE OR UPDATE ON access.live_copy_role_gate
    FOR EACH ROW EXECUTE FUNCTION access.guard_live_copy_role_gate();

CREATE TRIGGER live_copy_seal_guard BEFORE DELETE OR UPDATE ON access.live_copy_seal
    FOR EACH ROW EXECUTE FUNCTION access.preserve_live_copy_seal();

CREATE TRIGGER live_copy_transition_guard BEFORE DELETE OR UPDATE ON access.live_copy_transition
    FOR EACH ROW EXECUTE FUNCTION access.guard_live_copy_transition();

CREATE TRIGGER membership_inverse_guard BEFORE DELETE OR UPDATE ON access.membership_inverse
    FOR EACH ROW EXECUTE FUNCTION access.guard_membership_inverse();

CREATE TRIGGER membership_inverse_terminal_guard BEFORE DELETE OR UPDATE ON access.membership_inverse_terminal
    FOR EACH ROW EXECUTE FUNCTION access.guard_membership_terminal();

CREATE TRIGGER native_continuation_delete BEFORE DELETE ON access.committed_continuation
    FOR EACH ROW EXECUTE FUNCTION access.guard_native_continuation_delete();

CREATE TRIGGER native_erasure_replay BEFORE INSERT ON access.committed_continuation_completion
    FOR EACH ROW EXECUTE FUNCTION access.guard_native_erasure_replay();

CREATE TRIGGER native_erasure_replay BEFORE INSERT ON access.committed_continuation_entry
    FOR EACH ROW EXECUTE FUNCTION access.guard_native_erasure_replay();

CREATE TRIGGER native_erasure_replay BEFORE INSERT ON access.operator_fence_page
    FOR EACH ROW EXECUTE FUNCTION access.guard_native_erasure_replay();

CREATE TRIGGER native_erasure_roles AFTER INSERT ON access.committed_continuation
    FOR EACH ROW EXECUTE FUNCTION access.record_native_continuation_roles();

CREATE TRIGGER native_erasure_roles AFTER INSERT ON access.committed_continuation_completion
    FOR EACH ROW EXECUTE FUNCTION access.record_native_continuation_roles();

CREATE TRIGGER native_erasure_roles AFTER INSERT ON access.committed_continuation_entry
    FOR EACH ROW EXECUTE FUNCTION access.record_native_continuation_roles();

CREATE TRIGGER native_erasure_roles AFTER INSERT ON access.operator_fence_page
    FOR EACH ROW EXECUTE FUNCTION access.record_native_continuation_roles();

CREATE TRIGGER operator_fence_page_immutable BEFORE DELETE OR UPDATE ON access.operator_fence_page
    FOR EACH ROW EXECUTE FUNCTION access.operator_fence_page_immutable();

CREATE TRIGGER operator_relation_version BEFORE UPDATE ON access.account
    FOR EACH ROW EXECUTE FUNCTION access.advance_operator_relation();

CREATE TRIGGER organization_member_publication_authority AFTER INSERT OR DELETE OR UPDATE ON access.organization_member
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER principal_assignment_publication_authority AFTER INSERT OR DELETE OR UPDATE ON access.principal_assignment
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER rating_controller AFTER INSERT OR UPDATE OF operator_account_id ON access.account
    FOR EACH ROW EXECUTE FUNCTION access.record_rating_controller();

CREATE TRIGGER realm_erasure_succession_custody BEFORE DELETE OR UPDATE ON access.realm_erasure_succession
    FOR EACH ROW EXECUTE FUNCTION access.guard_realm_erasure_succession();

CREATE TRIGGER realm_membership_transition_guard BEFORE DELETE OR UPDATE ON access.realm_membership_transition
    FOR EACH ROW EXECUTE FUNCTION access.guard_realm_membership_transition();

CREATE TRIGGER registration_retirement_immutable BEFORE DELETE OR UPDATE OR TRUNCATE ON access.lifecycle_registration_retirement
    FOR EACH STATEMENT EXECUTE FUNCTION access.registration_retirement_immutable();

CREATE TRIGGER resource_denial_publication_authority AFTER INSERT OR DELETE OR UPDATE ON access.resource_denial
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER resource_denial_source_reset AFTER TRUNCATE ON access.resource_denial
    FOR EACH STATEMENT EXECUTE FUNCTION access.replace_resource_denial_source();

CREATE TRIGGER resource_denial_version_writer AFTER INSERT OR DELETE OR UPDATE ON access.resource_denial
    FOR EACH ROW EXECUTE FUNCTION access.record_resource_denial_version();

CREATE TRIGGER resource_grant_publication_authority AFTER INSERT OR DELETE OR UPDATE ON access.resource_grant
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER resource_initialization_publication_authority AFTER INSERT OR DELETE OR UPDATE OF route, resource_id, resource_type, creator_id, initialized_at ON access.resource_initialization
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE CONSTRAINT TRIGGER resource_role_provenance_deliver AFTER INSERT ON access.resource_role_provenance DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION access.deliver_resource_role_provenance();

CREATE TRIGGER resource_role_provenance_immutable BEFORE UPDATE ON access.resource_role_provenance
    FOR EACH ROW EXECUTE FUNCTION access.guard_resource_role_provenance();

CREATE TRIGGER resource_role_provenance_new AFTER INSERT ON access.resource_role_grant
    FOR EACH ROW EXECUTE FUNCTION access.capture_resource_role_provenance();

CREATE TRIGGER resource_role_provenance_non_context BEFORE INSERT ON access.resource_role_provenance FOR EACH ROW WHEN (((new.resource_type <> 'semantic.context'::text) AND (new.delivery = 'pending'::text))) EXECUTE FUNCTION access.classify_non_context_role_provenance();

CREATE TRIGGER resource_role_provenance_old BEFORE DELETE ON access.resource_role_grant
    FOR EACH ROW EXECUTE FUNCTION access.capture_resource_role_provenance();

CREATE TRIGGER resource_role_publication_authority AFTER INSERT OR DELETE OR UPDATE ON access.resource_role_grant
    FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();

CREATE TRIGGER stamp_discovery_population BEFORE INSERT OR UPDATE OF partition_no, revision, claim_revision, population ON access.account_discovery_population
    FOR EACH ROW EXECUTE FUNCTION access.stamp_discovery_population();

CREATE TRIGGER workflow_approval_immutable AFTER UPDATE ON access.workflow_approval
    FOR EACH ROW EXECUTE FUNCTION access.workflow_approval_immutable();

-- Foreign keys
ALTER TABLE access.account_discovery_claim_cursor
    ADD CONSTRAINT account_discovery_claim_cursor_route_account_id_fkey
    FOREIGN KEY (route, account_id)
    REFERENCES access.account(route, account_id) ON DELETE CASCADE;

ALTER TABLE access.agent_identity_technical_role
    ADD CONSTRAINT agent_identity_technical_role_route_account_id_direction_r_fkey
    FOREIGN KEY (route, account_id, direction, receipt_id)
    REFERENCES access.agent_identity_technical_source(route, account_id, direction, receipt_id);

ALTER TABLE access.auth_erasure_cut_partition
    ADD CONSTRAINT auth_erasure_cut_partition_cut_id_fkey
    FOREIGN KEY (cut_id)
    REFERENCES access.auth_erasure_cut(cut_id);

ALTER TABLE access.auth_erasure_cut_partition
    ADD CONSTRAINT auth_erasure_cut_partition_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES access.auth_erasure_source(partition_no);

ALTER TABLE access.auth_erasure_live_partition
    ADD CONSTRAINT auth_erasure_live_partition_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES access.auth_erasure_source(partition_no);

ALTER TABLE access.auth_erasure_live_receiver
    ADD CONSTRAINT auth_erasure_live_receiver_cut_id_fkey
    FOREIGN KEY (cut_id)
    REFERENCES access.auth_erasure_cut(cut_id);

ALTER TABLE access.auth_erasure_live_subscription
    ADD CONSTRAINT auth_erasure_live_subscription_cut_id_fkey
    FOREIGN KEY (cut_id)
    REFERENCES access.auth_erasure_live_receiver(cut_id);

ALTER TABLE access.auth_erasure_live_subscription
    ADD CONSTRAINT auth_erasure_live_subscription_cut_id_partition_no_fkey
    FOREIGN KEY (cut_id, partition_no)
    REFERENCES access.auth_erasure_cut_partition(cut_id, partition_no);

ALTER TABLE access.auth_erasure_live_subscription
    ADD CONSTRAINT auth_erasure_live_subscription_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES access.auth_erasure_live_partition(partition_no);

ALTER TABLE access.auth_erasure_obligation
    ADD CONSTRAINT auth_erasure_obligation_route_account_id_fkey
    FOREIGN KEY (route, account_id)
    REFERENCES access.erasure(route, account_id);

ALTER TABLE access.auth_history_proof
    ADD CONSTRAINT auth_history_proof_route_account_id_fkey
    FOREIGN KEY (route, account_id)
    REFERENCES access.erasure(route, account_id);

ALTER TABLE access.auth_receiving_closure
    ADD CONSTRAINT auth_receiving_closure_route_account_id_fkey
    FOREIGN KEY (route, account_id)
    REFERENCES access.auth_receiving_obligation(route, account_id);

ALTER TABLE access.auth_receiving_control
    ADD CONSTRAINT auth_receiving_control_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES access.auth_erasure_source(partition_no);

ALTER TABLE access.auth_receiving_obligation
    ADD CONSTRAINT auth_receiving_obligation_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES access.auth_receiving_control(partition_no);

ALTER TABLE access.auth_receiving_obligation
    ADD CONSTRAINT auth_receiving_obligation_route_account_id_fkey
    FOREIGN KEY (route, account_id)
    REFERENCES access.erasure(route, account_id);

ALTER TABLE access.committed_continuation
    ADD CONSTRAINT committed_continuation_route_account_id_fkey
    FOREIGN KEY (route, account_id)
    REFERENCES access.account(route, account_id);

ALTER TABLE access.current_action_grant_due
    ADD CONSTRAINT current_action_grant_due_interval_key_fkey
    FOREIGN KEY (interval_key)
    REFERENCES access.resource_grant(erasure_key) ON DELETE CASCADE;

ALTER TABLE access.current_action_grant_key
    ADD CONSTRAINT current_action_grant_key_interval_key_fkey
    FOREIGN KEY (interval_key)
    REFERENCES access.resource_grant(erasure_key) ON DELETE CASCADE;

ALTER TABLE access.current_resource_role_due
    ADD CONSTRAINT current_resource_role_due_interval_key_fkey
    FOREIGN KEY (route, explicit_interval_key)
    REFERENCES access.resource_role_grant(route, erasure_key) ON DELETE CASCADE;

ALTER TABLE access.current_resource_role_key
    ADD CONSTRAINT current_resource_role_key_interval_key_fkey
    FOREIGN KEY (route, explicit_interval_key)
    REFERENCES access.resource_role_grant(route, erasure_key) ON DELETE CASCADE;

ALTER TABLE access.erasure_acknowledgement
    ADD CONSTRAINT erasure_acknowledgement_route_account_id_fkey
    FOREIGN KEY (route, account_id)
    REFERENCES access.erasure(route, account_id);

ALTER TABLE access.erasure_late_item
    ADD CONSTRAINT erasure_late_item_route_account_id_fkey
    FOREIGN KEY (route, account_id)
    REFERENCES access.erasure(route, account_id);

ALTER TABLE access.erasure_native_blocked
    ADD CONSTRAINT erasure_native_blocked_progress_id_fkey
    FOREIGN KEY (progress_id)
    REFERENCES access.erasure_native_progress(progress_id);

ALTER TABLE access.erasure_native_consumed_child
    ADD CONSTRAINT erasure_native_consumed_child_progress_id_fkey
    FOREIGN KEY (progress_id)
    REFERENCES access.erasure_native_progress(progress_id);

ALTER TABLE access.erasure_native_progress
    ADD CONSTRAINT erasure_native_progress_route_account_id_fkey
    FOREIGN KEY (route, account_id)
    REFERENCES access.erasure(route, account_id);

ALTER TABLE access.erasure_progress
    ADD CONSTRAINT erasure_progress_route_account_id_fkey
    FOREIGN KEY (route, account_id)
    REFERENCES access.erasure(route, account_id);

ALTER TABLE access.erasure
    ADD CONSTRAINT erasure_route_account_id_fkey
    FOREIGN KEY (route, account_id)
    REFERENCES access.account(route, account_id);

ALTER TABLE access.live_copy_bootstrap
    ADD CONSTRAINT live_copy_bootstrap_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES core.partition(partition_no);

ALTER TABLE access.live_copy_domain
    ADD CONSTRAINT live_copy_domain_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES core.partition(partition_no);

ALTER TABLE access.operator_fence_page
    ADD CONSTRAINT operator_fence_page_route_continuation_id_fkey
    FOREIGN KEY (route, continuation_id)
    REFERENCES access.committed_continuation(route, continuation_id);

ALTER TABLE access.private_file_chunk
    ADD CONSTRAINT private_file_chunk_route_account_id_snapshot_id_fkey
    FOREIGN KEY (route, account_id, snapshot_id)
    REFERENCES access.private_file(route, account_id, snapshot_id);

ALTER TABLE access.private_file
    ADD CONSTRAINT private_file_route_account_id_snapshot_id_fkey
    FOREIGN KEY (route, account_id, snapshot_id)
    REFERENCES access.private_file_identity(route, account_id, snapshot_id);

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'The initial database baseline cannot be rolled back';
END $$;
