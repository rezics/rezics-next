-- migrate:up
-- The issuer owns one Global context and maintains its local account census independently of Main.

-- Resolve SQL function bodies after their tables and peer routines are installed.
SET LOCAL check_function_bodies = false;

CREATE SCHEMA platform_control;

CREATE SCHEMA semantic;

CREATE FUNCTION access.account_discovery_after() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r integer; a uuid; v bigint; delta integer := 0;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF OLD.state = 'active' AND NOT OLD.authn_fenced THEN delta := delta - 1; END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    IF NEW.state = 'active' AND NOT NEW.authn_fenced THEN delta := delta + 1; END IF;
    r := NEW.route; a := NEW.account_id; v := NEW.discovery_revision;
  ELSE
    r := OLD.route; a := OLD.account_id; v := nextval('access.account_discovery_revision');
  END IF;
  UPDATE access.account_discovery_population SET population = population + delta, revision = v WHERE partition_no = r >> 4;
  IF TG_OP <> 'UPDATE' OR NOT access.native_terminal_account_ready(OLD) THEN
    INSERT INTO access.account_discovery_intent VALUES (r, a, v)
      ON CONFLICT (route, account_id) DO UPDATE SET revision = EXCLUDED.revision;
  END IF;
  IF TG_OP = 'DELETE' OR NEW.state = 'deleted' THEN
    DELETE FROM access.account_discovery_claim_cursor WHERE route = r AND account_id = a;
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION access.account_discovery_before() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE p integer;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.route, NEW.account_id) IS DISTINCT FROM (OLD.route, OLD.account_id) THEN
    RAISE EXCEPTION 'Account discovery source keys are immutable';
  END IF;
  p := CASE WHEN TG_OP = 'DELETE' THEN OLD.route >> 4 ELSE NEW.route >> 4 END;
  -- Serialize allocation with the native head; a late commit must advance it too.
  PERFORM 1 FROM access.account_discovery_population WHERE partition_no = p FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account discovery census is not installed'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  NEW.discovery_revision := nextval('access.account_discovery_revision');
  RETURN NEW;
END $$;

CREATE FUNCTION access.account_discovery_claim_after() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r integer; v bigint;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD.route; v := nextval('access.account_discovery_revision');
  ELSE r := NEW.route; v := NEW.discovery_revision; END IF;
  UPDATE access.account_discovery_population SET claim_revision = v WHERE partition_no = r >> 4;
  IF TG_OP <> 'INSERT' AND OLD.account_id IS NOT NULL THEN
    INSERT INTO access.account_discovery_claim_intent VALUES (r, OLD.account_id, v)
      ON CONFLICT (route, account_id) DO UPDATE SET revision = EXCLUDED.revision;
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.account_id IS NOT NULL THEN
    INSERT INTO access.account_discovery_claim_intent VALUES (r, NEW.account_id, v)
      ON CONFLICT (route, account_id) DO UPDATE SET revision = EXCLUDED.revision;
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION access.account_discovery_claim_before() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE p integer;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.route, NEW.normalized_handle) IS DISTINCT FROM (OLD.route, OLD.normalized_handle) THEN
    RAISE EXCEPTION 'Account discovery claim keys are immutable';
  END IF;
  p := CASE WHEN TG_OP = 'DELETE' THEN OLD.route >> 4 ELSE NEW.route >> 4 END;
  PERFORM 1 FROM access.account_discovery_population WHERE partition_no = p FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account discovery census is not installed'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  NEW.discovery_revision := nextval('access.account_discovery_revision');
  RETURN NEW;
END $$;

CREATE FUNCTION access.account_discovery_truncate() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_TABLE_NAME = 'account' THEN
    UPDATE access.account_discovery_population SET population = 0, revision = nextval('access.account_discovery_revision');
  ELSE
    UPDATE access.account_discovery_population SET claim_revision = nextval('access.account_discovery_revision');
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION access.agent_identity_recovery_valid(i access.agent_identity_intent) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
 SELECT EXISTS (
  SELECT 1 FROM access.agent_identity_recovery a
  JOIN core.receipt r ON r.partition_no=a.source_partition AND r.principal_kind='account'
    AND r.principal_id=a.requested_by AND r.command_kind=i.native_command_kind
    AND r.idempotency_key=i.native_receipt_key AND r.transaction_id=a.source_transaction_id
    AND r.epoch=a.source_epoch AND r.position=a.source_position AND r.payload_state='present'
    AND r.xmin::text<>pg_current_xact_id()::text
  JOIN core.receipt c ON c.partition_no=a.source_partition AND c.principal_kind='account'
    AND c.principal_id=a.requested_by AND c.command_kind='access.agent-identity.recover'
    AND c.idempotency_key=a.recovery_receipt_key
    AND c.transaction_id=a.recovery_transaction_id AND c.epoch=a.recovery_epoch
    AND c.position=a.recovery_position AND c.xmin::text=pg_current_xact_id()::text
    AND c.payload_state='present'
    AND c.request_digest=sha256(convert_to(format('[%s,%s,%s,%s,%s,%s]',
      to_json(i.delivery_key),to_json(i.source_transaction_id::text),i.source_epoch,
      to_json(i.source_position::text),to_json(i.intent_digest),to_json(a.verification_intent_digest)), 'UTF8'))
  JOIN core.partition p ON p.partition_no=a.source_partition AND p.write_state='active'
    AND p.epoch=a.source_epoch AND p.position>=a.recovery_position
  JOIN access.agent_identity_intent v ON v.route=i.route AND v.account_id=i.account_id
    AND v.direction='account-agent.verify' AND v.receipt_id=i.verification_receipt_id
    AND v.intent_digest=a.verification_intent_digest AND NOT v.minimized
    AND v.xmin::text<>pg_current_xact_id()::text
    AND v.source_epoch=i.source_epoch AND v.catalogue_id=i.catalogue_id
    AND v.source_position<r.position
    AND v.agent_id=i.agent_id AND v.account_kind=i.account_kind AND v.release=i.release
  WHERE (a.route,a.account_id,a.direction,a.receipt_id)=(i.route,i.account_id,i.direction,i.receipt_id)
    AND a.xmin::text=pg_current_xact_id()::text
    AND a.requested_by=i.requested_by AND a.decided_by IS NOT DISTINCT FROM i.decided_by
    AND a.source_partition=i.source_partition AND a.source_epoch=i.source_epoch
    AND a.source_position=i.source_position AND a.source_transaction_id=i.source_transaction_id
    AND a.intent_digest=i.intent_digest AND NOT i.minimized
    AND i.direction='account-agent.unverify' AND i.pending_receipt_id=i.receipt_id
    AND i.request_id IS NULL AND i.decision_route IS NULL AND i.decision_receipt_id IS NULL
    AND i.decision_epoch IS NULL AND i.decision_position IS NULL AND i.decision_transaction_id IS NULL
    AND i.delivery_key=format('["%s","%s","%s"]',i.direction,i.account_id::text,i.receipt_id::text)
    AND i.workflow_id='accounts.agent-verification-reversal:'||i.account_id::text||':'||i.receipt_id::text
    AND i.intent=jsonb_build_object('kind','unmerge','original',i.agent_id::text,
      'undoJob',jsonb_build_object('jobId',i.undo_job_id::text,'epoch',i.undo_job_epoch::text),
      'verificationReceipt',i.verification_receipt_id::text,'release',v.release)
    AND i.intent_digest=encode(sha256(convert_to(format(
      '[{"kind":"unmerge","original":%s,"release":%s,"undoJob":{"epoch":%s,"jobId":%s},"verificationReceipt":%s},{"account":%s,"kind":"account-agent.unverify","receipt":%s}]',
      to_json(i.agent_id::text),to_json(i.release),to_json(i.undo_job_epoch::text),to_json(i.undo_job_id::text),
      to_json(i.verification_receipt_id::text),to_json(i.account_id::text),to_json(i.receipt_id::text)), 'UTF8')), 'hex')
    AND r.response=jsonb_build_object('accountId',i.account_id::text,'receiptId',i.receipt_id::text,
      'requestedBy',i.requested_by::text,'kind',i.disposition,'reason',i.reason,
      'catalogueSubjectId',i.catalogue_id::text,'verificationReceiptId',i.verification_receipt_id::text)
    AND i.decided_by IS NOT DISTINCT FROM CASE WHEN i.disposition='revoked' THEN i.requested_by END
    AND ((r.command_kind='access.agent-verification.deleted' AND i.disposition='revoked'
       AND i.reason='Account deleted' AND i.requested_by=i.account_id
       AND r.request_digest=sha256(convert_to(i.account_id::text,'UTF8'))
       AND EXISTS (SELECT 1 FROM access.account t WHERE t.route=i.route AND t.account_id=i.account_id
         AND t.state='deleted'))
     OR (r.command_kind='access.agent-verification.'||i.disposition AND EXISTS (
       SELECT 1 FROM editorial.write_basis b WHERE b.partition_no=r.partition_no
         AND b.transaction_id=r.transaction_id AND b.principal_kind='account' AND b.principal_id=r.principal_id
         AND b.epoch=r.epoch AND b.position=r.position)))
 );
$$;

CREATE FUNCTION access.check_agent_identity_retention(i access.agent_identity_intent, p_role text) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE m core.agent_identity_work; inv core.agent_identity_inventory;
 o core.agent_identity_sdk_obligation; b jsonb; ref jsonb; erased uuid; c record;
 l record; role_hash bytea; supported_roles boolean; n integer:=0; k integer; r record;
BEGIN
 IF i.source_partition<>0 OR p_role IS NULL OR p_role NOT IN ('subject','requester','decider') THEN
   RAISE EXCEPTION 'identity retention source home unavailable' USING ERRCODE='23514'; END IF;
 SELECT * INTO STRICT m FROM core.agent_identity_work WHERE source_key=i.delivery_key FOR SHARE;
 ref:=m.history_authority->'reference'; b:=ref->'barrier';
 erased:=CASE p_role WHEN 'subject' THEN i.account_id WHEN 'requester' THEN i.requested_by ELSE i.decided_by END;
 IF erased IS NULL OR ref->>'erasedRole' IS DISTINCT FROM p_role OR
    b->>'accountId' IS DISTINCT FROM erased::text OR (b->>'accountRoute')::integer/16<>0 OR
    ref->'receipt' IS DISTINCT FROM jsonb_build_object('kind',i.direction,'account',i.account_id,'receipt',i.receipt_id) OR
    ref->>'sourceDigest' IS DISTINCT FROM i.intent_digest OR
    ref->'source' IS DISTINCT FROM jsonb_build_object('partition',i.source_partition,'epoch',i.source_epoch,
      'position',i.source_position::text,'transactionId',i.source_transaction_id) OR
    m.workflow_id IS DISTINCT FROM i.workflow_id OR m.source->>'digest' IS DISTINCT FROM i.intent_digest OR
    m.sdk_readiness IS NULL OR m.sdk_closure IS NULL OR m.sdk_retirement_receipt IS NULL OR
    (p_role='subject' AND m.history_authority->>'disposition' IS DISTINCT FROM 'discharged') OR
    (p_role<>'subject' AND m.history_authority->>'disposition' IS DISTINCT FROM 'transferred') THEN
   RAISE EXCEPTION 'identity retention original custody changed' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM access.erasure e JOIN access.account a ON a.route=e.route AND a.account_id=e.account_id
   WHERE e.route=(b->>'accountRoute')::integer AND e.account_id=erased
     AND e.version=(b->>'version')::integer AND e.at=(b->>'at')::timestamptz
     AND a.state='deleted' AND a.authn_fenced FOR SHARE OF e,a;
 IF NOT FOUND THEN RAISE EXCEPTION 'identity retention root changed' USING ERRCODE='23514'; END IF;
 PERFORM core.check_agent_identity_history(m.custody_id,m.sdk_readiness->'binding',m.history_authority,m.sdk_closure,'closure');
 PERFORM core.check_agent_identity_history_absence(m.custody_id);
 -- Recovered originals have additional native serializers. Their missing finite
 -- cut stays unknown; this migration does not invent historical associations.
 PERFORM 1 FROM access.agent_identity_recovery WHERE route=i.route AND account_id=i.account_id
   AND direction=i.direction AND receipt_id=i.receipt_id FOR SHARE;
 IF FOUND THEN RAISE EXCEPTION 'identity retention recovery copies unavailable' USING ERRCODE='23514'; END IF;
 SELECT * INTO STRICT inv FROM core.agent_identity_inventory WHERE partition_no=i.source_partition
   AND source_route=i.route AND source_account_id=i.account_id AND source_direction=i.direction
   AND source_receipt_id=i.receipt_id FOR SHARE;
 SELECT * INTO STRICT o FROM core.agent_identity_sdk_obligation WHERE partition_no=i.source_partition
   AND source_route=i.route AND source_account_id=i.account_id AND source_direction=i.direction
   AND source_receipt_id=i.receipt_id FOR SHARE;
 IF inv.state<>'sealed' OR inv.native_writer_state<>'closed' OR inv.producer_version<>1 OR
    inv.conversion_coverage<>'native-receipt-outbox/v1' OR cardinality(inv.expected_locators) NOT BETWEEN 2 AND 3 OR
    inv.generation<>o.generation OR inv.receiver_epoch<>i.source_epoch OR
    (inv.source_digest,inv.source_epoch,inv.source_position,inv.source_transaction_id) IS DISTINCT FROM
    (i.intent_digest,i.source_epoch,i.source_position,i.source_transaction_id) THEN
   RAISE EXCEPTION 'identity retention native cut changed' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM core.history_family_domain WHERE singleton AND generation=inv.domain_generation FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'identity retention restore changed' USING ERRCODE='23514'; END IF;
 -- The actual durable receiving row has its own full role digest, later proof,
 -- physical absence and current generation-2 locks; an SDK receipt alone cannot pass.
 FOR c IN SELECT 'durable-work/v1'::text AS artifact_type,
     decode('0103','hex')||convert_to(m.custody_id::text,'UTF8') AS locator,
     m.receiver_epoch AS receiver_epoch
   UNION ALL SELECT h.artifact_type,h.locator,h.receiver_epoch FROM (
     SELECT * FROM core.agent_identity_history_copy WHERE partition_no=i.source_partition
       AND source_route=i.route AND source_account_id=i.account_id AND source_direction=i.direction
       AND source_receipt_id=i.receipt_id ORDER BY artifact_type,locator LIMIT 4 FOR SHARE
   ) h WHERE h.source_digest=i.intent_digest AND h.source_epoch=i.source_epoch
     AND h.source_position=i.source_position AND h.source_transaction_id=i.source_transaction_id
     AND h.domain_generation=inv.domain_generation AND h.receiver_epoch=inv.receiver_epoch
 LOOP
   n:=n+1;
   IF n>4 OR (c.artifact_type<>'durable-work/v1' AND NOT c.locator=ANY(inv.expected_locators)) THEN
     RAISE EXCEPTION 'identity retention copy cut changed' USING ERRCODE='23514'; END IF;
   SELECT sha256(convert_to(replace(json_agg(json_build_array(account_route,account_id,roles)
       ORDER BY account_route,account_id)::text,' ',''),'UTF8')),count(*),bool_and(minimizer_version=1) INTO role_hash,k,supported_roles FROM (
     SELECT account_route,account_id,roles,minimizer_version FROM core.history_locator WHERE partition_no=0
       AND artifact_type=c.artifact_type AND locator=c.locator ORDER BY account_route,account_id LIMIT 65 FOR SHARE
   ) scope;
   IF k NOT BETWEEN 1 AND 64 OR supported_roles IS DISTINCT FROM true THEN RAISE EXCEPTION 'identity retention role union changed' USING ERRCODE='23514'; END IF;
   PERFORM 1 FROM core.history_receiving_proof p JOIN core.history_locator l
     ON l.partition_no=p.partition_no AND l.account_route=p.account_route AND l.account_id=p.account_id
       AND l.artifact_type=p.artifact_type AND l.locator=p.locator
     JOIN core.history_seal s ON s.partition_no=l.partition_no AND s.account_route=l.account_route AND s.account_id=l.account_id
     WHERE p.partition_no=0 AND p.account_route=(b->>'accountRoute')::integer AND p.account_id=erased
       AND p.artifact_type=c.artifact_type AND p.locator=c.locator AND p.role_digest=role_hash
       AND p.barrier_version=(b->>'version')::integer AND p.barrier_at=b->>'at' AND p.partition_epoch=c.receiver_epoch
       AND l.state='minimized' AND l.proof_barrier=erased AND l.minimizer_version=1
       AND s.phase<>'open' AND s.barrier_id=erased FOR SHARE OF p,l,s;
   IF NOT FOUND THEN RAISE EXCEPTION 'identity retention receiving copy pending' USING ERRCODE='23514'; END IF;
 END LOOP;
 IF n<>cardinality(inv.expected_locators)+1 THEN
   RAISE EXCEPTION 'identity retention copy cut incomplete' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM core.history_work WHERE partition_no=0 AND work_id=m.custody_id
   AND owner='access.agent-identity' AND request_digest=m.request_digest AND state='retired'
   AND owner_ready AND absence_verified AND request IS NULL AND scope IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'identity retention durable physical copy remains' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM core.receipt WHERE partition_no=0 AND principal_kind=inv.native_principal_kind
   AND principal_id=inv.native_principal_id AND command_kind=inv.native_command_kind AND idempotency_key=inv.native_receipt_key
   AND transaction_id=i.source_transaction_id AND epoch=i.source_epoch AND position=i.source_position
   AND payload_state='minimized' AND response='null'::jsonb FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'identity retention receipt physical copy remains' USING ERRCODE='23514'; END IF;
 k:=0;
 FOR r IN SELECT * FROM core.outbox WHERE partition_no=0 AND position=i.source_position
   ORDER BY event_seq LIMIT 3 FOR SHARE
 LOOP
   k:=k+1;
   IF k>2 OR r.epoch<>i.source_epoch OR r.payload_state<>'minimized' OR r.data<>'{}'::jsonb OR r.subject IS NOT NULL
     OR r.type IS DISTINCT FROM inv.expected_event_types[k] THEN
     RAISE EXCEPTION 'identity retention outbox physical copy remains' USING ERRCODE='23514'; END IF;
   -- Never delete consumer rows to obtain absence. Only an exact original mapped
   -- execution may reuse the already locked receiving closure. Wrapper/foreign
   -- executions retain their independent byte/writer obligations.
   n:=0;
   FOR l IN SELECT * FROM core.history_event_consumer WHERE partition_no=0 AND position=r.position
     AND event_seq=r.event_seq ORDER BY consumer LIMIT 33 FOR SHARE
   LOOP
     n:=n+1;
     IF n>32 OR l.workflow_id<>m.workflow_id OR l.state NOT IN ('completed','transferred') OR
        o.handoff_partition<>0 OR o.handoff_epoch<>r.epoch OR o.handoff_position<>r.position OR
        o.handoff_event_type<>r.type OR o.handoff_transaction_id<>i.source_transaction_id OR
        l.consumer<>'agent_verification_reversal' OR i.direction<>'account-agent.unverify' THEN
       RAISE EXCEPTION 'outbox-receiving-custody-unavailable' USING ERRCODE='23514'; END IF;
   END LOOP;
 END LOOP;
 IF k<>cardinality(inv.expected_event_types) THEN
   RAISE EXCEPTION 'identity retention original outbox incomplete' USING ERRCODE='23514'; END IF;
END $$;

CREATE FUNCTION access.guard_agent_identity_intent() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE role text; erased uuid;
BEGIN
 IF TG_OP<>'UPDATE' OR TG_TABLE_NAME<>'agent_identity_intent' THEN
   RAISE EXCEPTION 'Account identity source requires receiving erasure custody' USING ERRCODE='23514'; END IF;
 IF (to_jsonb(NEW)-ARRAY['requested_by','decided_by','reason','intent','minimized']) IS DISTINCT FROM
    (to_jsonb(OLD)-ARRAY['requested_by','decided_by','reason','intent','minimized']) THEN
   RAISE EXCEPTION 'Immutable account identity source' USING ERRCODE='23514'; END IF;
 SELECT history_authority->'reference'->>'erasedRole',
   (history_authority->'reference'->'barrier'->>'accountId')::uuid INTO role,erased
   FROM core.agent_identity_work WHERE source_key=OLD.delivery_key FOR SHARE;
 PERFORM access.check_agent_identity_retention(OLD,role);
 IF NEW.requested_by IS DISTINCT FROM (CASE WHEN OLD.requested_by=erased THEN NULL ELSE OLD.requested_by END) OR
    NEW.decided_by IS DISTINCT FROM (CASE WHEN OLD.decided_by=erased THEN NULL ELSE OLD.decided_by END) OR
    NEW.reason IS DISTINCT FROM (CASE WHEN OLD.decided_by=erased THEN NULL ELSE OLD.reason END) OR
    NEW.minimized IS DISTINCT FROM (OLD.minimized OR role='subject') OR
    NEW.intent IS DISTINCT FROM (CASE WHEN role='subject' THEN '{}'::jsonb ELSE OLD.intent END) THEN
   RAISE EXCEPTION 'identity retention may minimize only the erased personal role' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION core.agent_identity_inventory_copy_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE i core.agent_identity_inventory;
BEGIN
 SELECT * INTO i FROM core.agent_identity_inventory WHERE partition_no=NEW.partition_no AND source_route=NEW.source_route
   AND source_account_id=NEW.source_account_id AND source_direction=NEW.source_direction AND source_receipt_id=NEW.source_receipt_id
   AND xmin::text=pg_current_xact_id()::text FOR UPDATE;
 IF NOT FOUND OR i.state<>'declared' OR
   (NEW.source_digest,NEW.source_epoch,NEW.source_position,NEW.source_transaction_id,NEW.receiver_epoch,NEW.domain_generation)
   IS DISTINCT FROM (i.source_digest,i.source_epoch,i.source_position,i.source_transaction_id,i.receiver_epoch,i.domain_generation) THEN
   RAISE EXCEPTION 'Identity copy requires original unsealed producer transaction' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION core.agent_identity_touch_receiving(p_partition integer, p_type text, p_locator bytea) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE r record; n integer:=0;
BEGIN
 FOR r IN SELECT source_route,source_account_id,source_direction,source_receipt_id
   FROM core.agent_identity_history_copy WHERE partition_no=p_partition AND artifact_type=p_type AND locator=p_locator
   ORDER BY source_route,source_account_id,source_direction,source_receipt_id LIMIT 2
 LOOP
   n:=n+1;
   IF n>1 THEN RAISE EXCEPTION 'Unconverted original identity association fanout' USING ERRCODE='23514'; END IF;
   UPDATE core.agent_identity_sdk_obligation SET generation=generation+1 WHERE partition_no=p_partition
     AND source_route=r.source_route AND source_account_id=r.source_account_id
     AND source_direction=r.source_direction AND source_receipt_id=r.source_receipt_id;
 END LOOP;
END; $$;

CREATE TABLE access.agent_identity_recovery (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    direction text NOT NULL,
    receipt_id uuid NOT NULL,
    requested_by uuid NOT NULL,
    decided_by uuid,
    source_partition integer NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    source_transaction_id uuid NOT NULL,
    intent_digest text NOT NULL,
    verification_intent_digest text NOT NULL,
    recovery_transaction_id uuid NOT NULL,
    recovery_epoch integer NOT NULL,
    recovery_position bigint NOT NULL,
    recovery_receipt_key text NOT NULL,
    CONSTRAINT agent_identity_recovery_check CHECK ((source_partition = (route / 16))),
    CONSTRAINT agent_identity_recovery_check1 CHECK ((source_transaction_id = receipt_id)),
    CONSTRAINT agent_identity_recovery_check2 CHECK ((recovery_transaction_id <> source_transaction_id)),
    CONSTRAINT agent_identity_recovery_check3 CHECK ((recovery_epoch = source_epoch)),
    CONSTRAINT agent_identity_recovery_check4 CHECK ((recovery_position > source_position)),
    CONSTRAINT agent_identity_recovery_check5 CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT agent_identity_recovery_direction_check CHECK ((direction = 'account-agent.unverify'::text)),
    CONSTRAINT agent_identity_recovery_intent_digest_check CHECK ((intent_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT agent_identity_recovery_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT agent_identity_recovery_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT agent_identity_recovery_verification_intent_digest_check CHECK ((verification_intent_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT agent_identity_recovery_pkey PRIMARY KEY (route, account_id, direction, receipt_id)
);

CREATE TABLE platform_control.installation (
    singleton boolean NOT NULL,
    installed_at timestamp with time zone DEFAULT now() NOT NULL,
    transferred_at timestamp with time zone,
    CONSTRAINT installation_singleton_check CHECK (singleton),
    CONSTRAINT installation_pkey PRIMARY KEY (singleton)
);

CREATE TABLE semantic.context (
    route integer NOT NULL,
    context_id uuid NOT NULL,
    kind text NOT NULL,
    CONSTRAINT context_context_id_check CHECK ((context_id = '00000000-0000-8000-8000-000000000000'::uuid)),
    CONSTRAINT context_kind_check CHECK ((kind = 'global'::text)),
    CONSTRAINT context_route_check CHECK ((route = 0)),
    CONSTRAINT context_pkey PRIMARY KEY (route, context_id)
);

-- Indexes
CREATE INDEX erasure_agent_identity_recovery_account_id ON access.agent_identity_recovery (account_id, route, direction, receipt_id);

CREATE INDEX erasure_agent_identity_recovery_decided_by ON access.agent_identity_recovery (decided_by, route, account_id, direction, receipt_id);

CREATE INDEX erasure_agent_identity_recovery_requested_by ON access.agent_identity_recovery (requested_by, route, account_id, direction, receipt_id);

-- Initial state
INSERT INTO platform_control.installation (singleton) VALUES (true);
INSERT INTO semantic.context (route, context_id, kind) VALUES (0, '00000000-0000-8000-8000-000000000000', 'global');

-- Triggers
CREATE TRIGGER account_discovery_after AFTER INSERT OR DELETE OR UPDATE ON access.account
    FOR EACH ROW EXECUTE FUNCTION access.account_discovery_after();

CREATE TRIGGER account_discovery_before BEFORE INSERT OR DELETE OR UPDATE ON access.account
    FOR EACH ROW EXECUTE FUNCTION access.account_discovery_before();

CREATE TRIGGER account_discovery_claim_after AFTER INSERT OR DELETE OR UPDATE ON access.handle_claim
    FOR EACH ROW EXECUTE FUNCTION access.account_discovery_claim_after();

CREATE TRIGGER account_discovery_claim_before BEFORE INSERT OR DELETE OR UPDATE ON access.handle_claim
    FOR EACH ROW EXECUTE FUNCTION access.account_discovery_claim_before();

CREATE TRIGGER account_discovery_claim_truncate AFTER TRUNCATE ON access.handle_claim
    FOR EACH STATEMENT EXECUTE FUNCTION access.account_discovery_truncate();

CREATE TRIGGER account_discovery_truncate AFTER TRUNCATE ON access.account
    FOR EACH STATEMENT EXECUTE FUNCTION access.account_discovery_truncate();

CREATE TRIGGER agent_identity_intent_immutable BEFORE DELETE OR UPDATE ON access.agent_identity_intent
    FOR EACH ROW EXECUTE FUNCTION access.guard_agent_identity_intent();

ALTER TABLE access.agent_identity_intent ENABLE ALWAYS TRIGGER agent_identity_intent_immutable;

CREATE TRIGGER agent_identity_recovery_immutable BEFORE DELETE OR UPDATE ON access.agent_identity_recovery
    FOR EACH ROW EXECUTE FUNCTION access.guard_agent_identity_intent();

ALTER TABLE access.agent_identity_recovery ENABLE ALWAYS TRIGGER agent_identity_recovery_immutable;

CREATE CONSTRAINT TRIGGER agent_identity_recovery_native_commit AFTER INSERT ON access.agent_identity_recovery DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION access.validate_agent_identity_recovery();

CREATE TRIGGER agent_identity_inventory_copy_guard BEFORE INSERT ON core.agent_identity_history_copy
    FOR EACH ROW EXECUTE FUNCTION core.agent_identity_inventory_copy_guard();

CREATE TRIGGER partition_coverage_change AFTER INSERT OR DELETE OR UPDATE OF partition_no, node, write_state, moved_to, epoch ON core.partition
    FOR EACH ROW EXECUTE FUNCTION core.capture_partition_coverage();

CREATE TRIGGER partition_coverage_truncate AFTER TRUNCATE ON core.partition
    FOR EACH STATEMENT EXECUTE FUNCTION core.clear_partition_coverage();

-- Foreign keys
ALTER TABLE access.agent_identity_recovery
    ADD CONSTRAINT agent_identity_recovery_route_account_id_direction_receipt_fkey
    FOREIGN KEY (route, account_id, direction, receipt_id)
    REFERENCES access.agent_identity_intent(route, account_id, direction, receipt_id);

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'The initial database baseline cannot be rolled back';
END $$;
