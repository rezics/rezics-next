-- migrate:up
-- Main discovery participates in Semantic publication and agent recovery.

-- Resolve SQL function bodies after their tables and peer routines are installed.
SET LOCAL check_function_bodies = false;

-- The native Auth source transfer must run before Main's shared-history ACK.
-- Only the Main lifecycle projection creates a retry, never a combined store.
CREATE TABLE access.main_auth_closure_retry (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    token uuid DEFAULT gen_random_uuid() NOT NULL,
    next_attempt timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    PRIMARY KEY (route, account_id),
    FOREIGN KEY (route, account_id) REFERENCES access.auth_erasure_obligation (route, account_id)
);

CREATE INDEX main_auth_closure_due ON access.main_auth_closure_retry (next_attempt, route, account_id);

-- Main erasure delivery. The nine owners can open a negative delivery
-- before the final Access ACK. Its arrival also wakes a pending positive.
-- Both the coordinator and acknowledgement already lock the same barrier.
-- A new retention resolution replaces the token even during a delivery.
CREATE TABLE access.main_erasure_dispatch (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    revision bigint DEFAULT 1 NOT NULL CHECK (revision > 0),
    token uuid DEFAULT gen_random_uuid() NOT NULL,
    next_attempt timestamp with time zone DEFAULT clock_timestamp(),
    accepted_revision bigint CHECK (accepted_revision BETWEEN 1 AND revision),
    PRIMARY KEY (route, account_id),
    FOREIGN KEY (route, account_id) REFERENCES access.erasure (route, account_id)
);

CREATE INDEX main_erasure_due ON access.main_erasure_dispatch (next_attempt, route, account_id)
    WHERE next_attempt IS NOT NULL;

CREATE FUNCTION access.queue_main_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE owners constant text[] := ARRAY['library','commerce','content','community','semantic','search',
                                        'imports','shared-history','delivery'];
BEGIN
  IF EXISTS (SELECT 1 FROM access.erasure e
             JOIN access.auth_erasure_obligation o USING (route,account_id,version,at)
             JOIN access.main_lifecycle_delivery d ON (d.partition_no,d.obligation_ordinal)=(o.partition_no,o.ordinal)
             WHERE e.route=NEW.route AND e.account_id=NEW.account_id AND e.version=1 AND e.workflow_until IS NOT NULL)
     AND (SELECT count(*) FROM access.erasure_acknowledgement
          WHERE route=NEW.route AND account_id=NEW.account_id AND participant=ANY(owners))=cardinality(owners) THEN
    INSERT INTO access.main_erasure_dispatch AS d(route,account_id) VALUES (NEW.route,NEW.account_id)
    ON CONFLICT (route,account_id) DO UPDATE
    SET revision=d.revision+1, token=excluded.token, next_attempt=LEAST(d.next_attempt,excluded.next_attempt);
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER main_erasure_native_changed AFTER UPDATE OF native_complete_at ON access.erasure_native_progress
    FOR EACH ROW WHEN (OLD.native_complete_at IS DISTINCT FROM NEW.native_complete_at)
    EXECUTE FUNCTION access.queue_main_erasure();

CREATE TRIGGER main_erasure_owner_changed AFTER INSERT OR UPDATE OF resolutions ON access.erasure_acknowledgement
    FOR EACH ROW WHEN (NEW.participant <> 'auth') EXECUTE FUNCTION access.queue_main_erasure();

CREATE TRIGGER main_erasure_frontier_delivered AFTER UPDATE OF workflow_until ON access.erasure
    FOR EACH ROW WHEN (NEW.workflow_until IS NOT NULL) EXECUTE FUNCTION access.queue_main_erasure();

CREATE TRIGGER main_erasure_late_changed AFTER INSERT OR UPDATE OF resolved_at ON access.erasure_late_item
    FOR EACH ROW EXECUTE FUNCTION access.queue_main_erasure();

-- Acknowledgement can only follow local visibility. Crash recovery scans this
-- unacknowledged set, never the historical receipt or event population.
CREATE TABLE access.main_authority_delivery (
    partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
    attempt_id uuid NOT NULL,
    queued_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    installation uuid NOT NULL,
    binding text NOT NULL CHECK (binding ~ '^[A-Za-z0-9_-]{43}$'),
    PRIMARY KEY (partition_no, attempt_id)
);

CREATE INDEX main_authority_delivery_age ON access.main_authority_delivery (queued_at);

-- Short-lived admission evidence only. Settlement never uses this row.
CREATE TABLE access.main_recovery (
    partition_no integer NOT NULL,
    installation uuid NOT NULL,
    binding text NOT NULL,
    worker_run uuid NOT NULL,
    database_name name NOT NULL,
    worker_role name NOT NULL,
    server_start timestamp with time zone NOT NULL,
    observed_at timestamp with time zone NOT NULL,
    oldest_delivery timestamp with time zone,
    newest_delivery timestamp with time zone,
    PRIMARY KEY (partition_no),
    CHECK ((partition_no = 0))
);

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
  PERFORM semantic.enqueue_account_public_filter(partition_no,revision,claim_revision)
    FROM access.account_discovery_population WHERE partition_no=r >> 4;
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
DECLARE p integer; predecessor bigint;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.route, NEW.account_id) IS DISTINCT FROM (OLD.route, OLD.account_id) THEN
    RAISE EXCEPTION 'Account discovery source keys are immutable';
  END IF;
  p := CASE WHEN TG_OP = 'DELETE' THEN OLD.route >> 4 ELSE NEW.route >> 4 END;
  -- Retain the original native owner while the same-home Source obligation commits.
  PERFORM 1 FROM core.partition WHERE partition_no=p AND write_state='active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account public-filter owner is unavailable'; END IF;
  -- Serialize allocation with the native head; a late commit must advance it too.
  SELECT revision INTO predecessor FROM access.account_discovery_population WHERE partition_no = p FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account discovery census is not installed'; END IF;
  -- Same local lock order as retained enrollment: Account head, then Source head.
  PERFORM 1 FROM semantic.public_filter_privacy_head WHERE partition_no=p FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account public-filter Source head is missing'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  -- A different intervening writer breaks the contiguous registration interval.
  -- Never start one from an update, including a reclaimed handle.
  NEW.discovery_registration_parent := CASE
    WHEN TG_OP='INSERT' AND NEW.state='pending' THEN predecessor
    WHEN TG_OP='UPDATE' AND OLD.discovery_revision=predecessor
      AND OLD.handle IS NOT DISTINCT FROM NEW.handle AND NOT OLD.authn_fenced AND NOT NEW.authn_fenced
      AND OLD.state IN ('pending','active') AND NEW.state IN ('pending','active') THEN OLD.discovery_registration_parent
    ELSE NULL END;
  -- AFTER triggers can see several writes from one statement. Closing over the
  -- exact native enqueue delta also excludes any other row in that statement.
  NEW.discovery_registration_writes := CASE
    WHEN NEW.discovery_registration_parent IS NULL THEN NULL
    WHEN TG_OP='INSERT' THEN 1 ELSE OLD.discovery_registration_writes+1 END;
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
  PERFORM semantic.enqueue_account_public_filter(partition_no,revision,claim_revision)
    FROM access.account_discovery_population WHERE partition_no=r >> 4;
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
DECLARE p integer; predecessor bigint;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.route, NEW.normalized_handle) IS DISTINCT FROM (OLD.route, OLD.normalized_handle) THEN
    RAISE EXCEPTION 'Account discovery claim keys are immutable';
  END IF;
  p := CASE WHEN TG_OP = 'DELETE' THEN OLD.route >> 4 ELSE NEW.route >> 4 END;
  -- Retain the original native owner while the same-home Source obligation commits.
  PERFORM 1 FROM core.partition WHERE partition_no=p AND write_state='active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account public-filter owner is unavailable'; END IF;
  SELECT claim_revision INTO predecessor FROM access.account_discovery_population WHERE partition_no = p FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account discovery census is not installed'; END IF;
  -- Same local lock order as retained enrollment: Account head, then Source head.
  PERFORM 1 FROM semantic.public_filter_privacy_head WHERE partition_no=p FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account public-filter Source head is missing'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  -- A different intervening writer breaks the contiguous registration interval.
  -- Never start one from an update, including a reclaimed handle.
  NEW.discovery_registration_parent := CASE
    WHEN TG_OP='INSERT' AND NEW.state='pending' THEN predecessor
    WHEN TG_OP='UPDATE' AND OLD.discovery_revision=predecessor
      AND NEW.account_id IS NOT NULL AND OLD.account_id=NEW.account_id
      AND OLD.state='pending' AND NEW.state='active' THEN OLD.discovery_registration_parent
    ELSE NULL END;
  -- AFTER triggers can see several writes from one statement. Closing over the
  -- exact native enqueue delta also excludes any other row in that statement.
  NEW.discovery_registration_writes := CASE
    WHEN NEW.discovery_registration_parent IS NULL THEN NULL
    WHEN TG_OP='INSERT' THEN 1 ELSE OLD.discovery_registration_writes+1 END;
  NEW.discovery_revision := nextval('access.account_discovery_revision');
  RETURN NEW;
END $$;

CREATE FUNCTION access.account_discovery_truncate() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE home integer;
BEGIN
  -- A table reset has no Account row identity. Each original native home remains
  -- independently dirty; no event delivery or clearing of intents retires it.
  FOR home IN SELECT partition_no FROM access.account_discovery_population ORDER BY partition_no LOOP
    PERFORM 1 FROM core.partition WHERE partition_no=home AND write_state='active' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Account public-filter owner is unavailable'; END IF;
    PERFORM 1 FROM access.account_discovery_population WHERE partition_no=home FOR UPDATE;
    PERFORM 1 FROM semantic.public_filter_privacy_head WHERE partition_no=home FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Account public-filter Source head is missing'; END IF;
    IF TG_TABLE_NAME = 'account' THEN
      UPDATE access.account_discovery_population SET population=0,
        revision=nextval('access.account_discovery_revision') WHERE partition_no=home;
    ELSE
      UPDATE access.account_discovery_population SET claim_revision=nextval('access.account_discovery_revision')
        WHERE partition_no=home;
    END IF;
    PERFORM semantic.enqueue_account_public_filter(partition_no,revision,claim_revision)
      FROM access.account_discovery_population WHERE partition_no=home;
  END LOOP;
  RETURN NULL;
END $$;

CREATE FUNCTION access.agent_identity_original_source_valid(home integer, s jsonb) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
 SELECT EXISTS (
  SELECT 1 FROM semantic.identity_epoch_receipt_binding b
  JOIN semantic.identity_epoch_receipt_claim c
    ON (c.partition_no,c.receipt_key,c.generation)=(b.partition_no,b.receipt_key,b.generation)
  JOIN semantic.identity_epoch_receipt_claim_commit k
    ON (k.partition_no,k.receipt_key,k.generation,k.transaction_id)=
       (c.partition_no,c.receipt_key,c.generation,c.transaction_id)
  JOIN semantic.identity_epoch_native_commit n
    ON (n.partition_no,n.transaction_id)=(c.partition_no,c.transaction_id)
    AND n.purpose='admission' AND n.xmin=k.xmin AND n.xmin=c.xmin
  JOIN core.partition p ON p.partition_no=c.partition_no AND p.write_state='active'
    AND p.epoch=n.epoch AND p.position>=n.position AND n.position>0
  WHERE b.partition_no=home AND b.receipt_key=s->'claim'->>'key'
    AND b.account_id::text=s->'input'->'receipt'->>'account' AND b.state='accepted'
    AND b.intent_digest=c.intent_digest AND (b.accepted_job,b.accepted_epoch)=(c.job_id,c.job_epoch)
    AND NOT c.imported AND c.xmin::text<>pg_current_xact_id()::text
    AND c.intent=s->'input'->'intent' AND c.receipt=s->'input'->'receipt' AND c.intent_digest=s->>'digest'
    AND s->'native'=jsonb_build_object('partition',n.partition_no,'epoch',n.epoch,
      'position',n.position::text,'transactionId',n.transaction_id::text)
    AND s->'job'=jsonb_build_object('jobId',c.job_id::text,'epoch',c.job_epoch::text)
    AND s->'claim'=jsonb_build_object('partition',c.partition_no,'key',c.receipt_key,
      'generation',c.generation::text,'transactionId',c.transaction_id::text,
      'home',c.job_home,'scope',c.scope_digest,'sources',c.sources)
 );
$$;

CREATE FUNCTION access.agent_identity_recovery_skeleton(s jsonb) RETURNS jsonb
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
 SELECT jsonb_build_object(
   'digest',s->'digest',
   'native',jsonb_build_object('partition',s->'native'->'partition','epoch',s->'native'->'epoch',
     'position',s->'native'->'position','transactionId',s->'native'->'transactionId'),
   'job',jsonb_build_object('jobId',s->'job'->'jobId','epoch',s->'job'->'epoch'),
   'claim',jsonb_build_object('partition',s->'claim'->'partition','generation',s->'claim'->'generation',
     'transactionId',s->'claim'->'transactionId','home',s->'claim'->'home','scope',s->'claim'->'scope'));
$$;

CREATE FUNCTION access.agent_identity_recovery_valid(i access.agent_identity_intent) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
 SELECT CASE WHEN NOT EXISTS (
   SELECT 1 FROM access.agent_identity_recovery a WHERE
     (a.route,a.account_id,a.direction,a.receipt_id)=(i.route,i.account_id,i.direction,i.receipt_id)
     AND a.original_source IS NOT NULL
 ) THEN access.agent_identity_retained_recovery_valid(i) ELSE EXISTS (
  SELECT 1 FROM access.agent_identity_recovery a
  JOIN core.receipt r ON r.partition_no=a.source_partition AND r.principal_kind='account'
    AND r.principal_id=a.requested_by AND r.command_kind=i.native_command_kind
    AND r.idempotency_key=i.native_receipt_key AND r.transaction_id=a.source_transaction_id
    AND r.epoch=a.source_epoch AND r.position=a.source_position AND r.payload_state='present'
    AND r.xmin::text<>pg_current_xact_id()::text
  JOIN core.receipt c ON c.partition_no=a.source_partition AND c.principal_kind='account'
    AND c.principal_id=a.requested_by AND c.command_kind='access.agent-identity.recover'
    AND c.idempotency_key=a.recovery_receipt_key AND c.transaction_id=a.recovery_transaction_id
    AND c.epoch=a.recovery_epoch AND c.position=a.recovery_position
    AND c.xmin::text=pg_current_xact_id()::text AND c.payload_state='present'
    AND encode(c.request_digest,'hex')=a.recovery_digest
    AND c.request_digest=sha256(convert_to(format('[%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s]',
      to_json(i.delivery_key),to_json(i.source_transaction_id::text),i.source_epoch,to_json(i.source_position::text),
      to_json(i.intent_digest),COALESCE(to_json(a.verification_intent_digest)::text,'null'),
      (a.original_source->'native'->'transactionId')::text,(a.original_source->'native'->'epoch')::text,
      (a.original_source->'native'->'position')::text,(a.original_source->'claim'->'generation')::text,
      (a.original_source->'job'->'jobId')::text,(a.original_source->'job'->'epoch')::text,
      (a.original_source->'claim'->'scope')::text,COALESCE(to_json(i.decision_transaction_id::text)::text,'null'),
      COALESCE(i.decision_epoch::text,'null'),COALESCE(to_json(i.decision_position::text)::text,'null')),'UTF8'))
  JOIN core.partition p ON p.partition_no=a.source_partition AND p.write_state='active'
    AND p.epoch=a.source_epoch AND p.position>=a.recovery_position
  WHERE (a.route,a.account_id,a.direction,a.receipt_id)=(i.route,i.account_id,i.direction,i.receipt_id)
    AND a.xmin::text=pg_current_xact_id()::text
    AND a.requested_by=i.requested_by AND a.decided_by IS NOT DISTINCT FROM i.decided_by
    AND a.source_partition=i.source_partition AND a.source_epoch=i.source_epoch
    AND a.source_position=i.source_position AND a.source_transaction_id=i.source_transaction_id
    AND a.intent_digest=i.intent_digest AND NOT i.minimized
    AND i.pending_receipt_id=r.transaction_id
    AND i.delivery_key=format('["%s","%s","%s"]',i.direction,i.account_id::text,i.receipt_id::text)
    AND a.original_source->'input'=jsonb_build_object('intent',i.intent,'receipt',
      jsonb_build_object('account',i.account_id::text,'kind',i.direction,'receipt',i.receipt_id::text))
    AND a.original_source->>'digest'=i.intent_digest
    AND i.intent->>'release'=i.release
    AND access.agent_identity_original_source_valid(i.source_partition,a.original_source)
    -- The original Source admission must never masquerade as the Account command.
    AND a.original_source->'native'->>'transactionId'<>i.source_transaction_id::text
    AND a.original_source->'native'->>'transactionId'<>a.recovery_transaction_id::text
    AND (a.original_source->'native'->>'position')::bigint>i.source_position
    AND (a.original_source->'native'->>'position')::bigint<a.recovery_position
    AND ((i.direction='account-agent.verify'
      AND a.original_source->'priorVerification'='null'::jsonb
      AND a.verification_intent_digest IS NULL AND i.verification_receipt_id IS NULL
      AND i.decided_by IS NOT NULL AND i.decision_route=0 AND i.decision_receipt_id=i.receipt_id
      AND i.decision_transaction_id=i.receipt_id AND i.decision_epoch>0 AND i.decision_position>0
      AND i.intent=jsonb_build_object('kind','merge','redirected',i.agent_id::text,
        'survivor',i.catalogue_id::text,'release',i.release)
      AND i.workflow_id='accounts.agent-verification:'||i.request_id::text||':'||i.receipt_id::text
      AND r.command_kind='access.agent-verification.pending'
      AND r.response=jsonb_build_object('requestId',i.request_id::text,'accountId',i.account_id::text)
      AND r.request_digest=sha256(convert_to(format('[%s,%s,%s,%s,%s]',to_json(i.request_id::text),
        to_json(i.account_id::text),to_json(i.account_kind),to_json(i.catalogue_id::text),
        to_json(i.receipt_id::text)),'UTF8')))
    OR (i.direction='account-agent.unverify'
      AND access.agent_identity_original_source_valid(i.source_partition,a.original_source->'priorVerification')
      AND (a.original_source->'priorVerification'->'native'->>'position')::bigint<i.source_position
      AND a.original_source->'priorVerification'->>'verificationReceipt'=i.verification_receipt_id::text
      AND a.original_source->'priorVerification'->>'digest'=a.verification_intent_digest
      AND a.original_source->'priorVerification'->'input'=jsonb_build_object('intent',
        jsonb_build_object('kind','merge','redirected',i.agent_id::text,'survivor',i.catalogue_id::text,'release',i.release),
        'receipt',jsonb_build_object('account',i.account_id::text,'kind','account-agent.verify',
          'receipt',i.verification_receipt_id::text))
      AND a.original_source->'priorVerification'->'job'=i.intent->'undoJob'
      AND i.intent=jsonb_build_object('kind','unmerge','original',i.agent_id::text,'release',i.release,
        'verificationReceipt',i.verification_receipt_id::text,'undoJob',
        jsonb_build_object('jobId',i.undo_job_id::text,'epoch',i.undo_job_epoch::text))
      AND i.request_id IS NULL AND i.decision_route IS NULL AND i.decision_receipt_id IS NULL
      AND i.decision_epoch IS NULL AND i.decision_position IS NULL AND i.decision_transaction_id IS NULL
      AND i.workflow_id='accounts.agent-verification-reversal:'||i.account_id::text||':'||i.receipt_id::text
      AND r.response=jsonb_build_object('accountId',i.account_id::text,'receiptId',i.receipt_id::text,
        'requestedBy',i.requested_by::text,'kind',i.disposition,'reason',i.reason,
        'catalogueSubjectId',i.catalogue_id::text,'verificationReceiptId',i.verification_receipt_id::text)
      AND i.decided_by IS NOT DISTINCT FROM CASE WHEN i.disposition='revoked' THEN i.requested_by END
      AND ((r.command_kind='access.agent-verification.deleted' AND i.disposition='revoked'
        AND i.reason='Account deleted' AND i.requested_by=i.account_id
        AND r.request_digest=sha256(convert_to(i.account_id::text,'UTF8'))
        AND EXISTS (SELECT 1 FROM access.account t WHERE t.route=i.route AND t.account_id=i.account_id AND t.state='deleted'))
      OR (r.command_kind='access.agent-verification.'||i.disposition AND EXISTS (
        SELECT 1 FROM editorial.write_basis b WHERE b.partition_no=r.partition_no AND b.transaction_id=r.transaction_id
          AND b.principal_kind='account' AND b.principal_id=r.principal_id AND b.epoch=r.epoch AND b.position=r.position)))))
 ) END;
$$;

CREATE FUNCTION access.agent_identity_retained_recovery_valid(i access.agent_identity_intent) RETURNS boolean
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

CREATE FUNCTION access.check_agent_identity_recovery_retention(i access.agent_identity_intent, p_role text, b jsonb, erased uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE a record; c core.agent_identity_recovery_inventory;
 h core.agent_identity_history_copy; role_hash bytea; actual_accounts jsonb; role_count integer;
 supported_roles boolean; n integer:=0; receiver record; receiver_count integer:=0;
 effects_position bigint; expected_workflow text;
BEGIN
 SELECT recovery_epoch,recovery_position,recovery_transaction_id,recovery_receipt_key,intent_digest,
   source_partition,source_epoch,source_position,source_transaction_id,requested_by,decided_by,
   original_source_minimized,
   CASE WHEN original_source_minimized THEN original_source ELSE NULL END AS original_source
   INTO a FROM access.agent_identity_recovery WHERE route=i.route AND account_id=i.account_id
     AND direction=i.direction AND receipt_id=i.receipt_id FOR SHARE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT * INTO c FROM core.agent_identity_recovery_inventory WHERE partition_no=i.source_partition
   AND source_route=i.route AND source_account_id=i.account_id AND source_direction=i.direction
   AND source_receipt_id=i.receipt_id FOR SHARE;
 IF NOT FOUND OR c.state<>'sealed' OR c.native_writer_state<>'closed' OR
    c.producer_version<>1 OR c.conversion_coverage<>'native-receipt-outbox/v1' OR
    cardinality(c.expected_locators)<>2 OR
    c.expected_event_types IS DISTINCT FROM ARRAY['com.rezics.access.account-updated.v1'] OR
    c.native_command_kind<>'access.agent-identity.recover' OR c.native_principal_kind<>'account' OR
    c.native_receipt_key IS DISTINCT FROM a.recovery_receipt_key OR
    c.source_digest IS DISTINCT FROM a.intent_digest OR
    (c.recovery_epoch,c.recovery_position,c.recovery_transaction_id)
      IS DISTINCT FROM (a.recovery_epoch,a.recovery_position,a.recovery_transaction_id) OR
    (a.source_partition,a.source_epoch,a.source_position,a.source_transaction_id,a.intent_digest)
      IS DISTINCT FROM (i.source_partition,i.source_epoch,i.source_position,i.source_transaction_id,i.intent_digest) OR
    c.receiver_epoch<>c.recovery_epoch OR
    NOT (a.requested_by IS NOT DISTINCT FROM i.requested_by OR
      (p_role='requester' AND a.requested_by IS NULL AND i.requested_by IS NOT NULL)) OR
    NOT (a.decided_by IS NOT DISTINCT FROM i.decided_by OR
      (p_role='decider' AND a.decided_by IS NULL AND i.decided_by IS NOT NULL)) OR
    (a.original_source_minimized AND
      (a.original_source IS NULL OR a.original_source IS DISTINCT FROM access.agent_identity_recovery_skeleton(a.original_source))) THEN
   RAISE EXCEPTION 'identity retention recovery cut changed' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM core.partition p JOIN core.history_family_domain d ON d.singleton
   WHERE p.partition_no=c.partition_no AND p.write_state='active' AND p.epoch=c.receiver_epoch
     AND d.generation=c.domain_generation AND p.position>=c.recovery_position FOR SHARE OF p,d;
 IF NOT FOUND THEN RAISE EXCEPTION 'identity retention recovery restore changed' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM core.receipt r WHERE r.partition_no=c.partition_no AND r.principal_kind=c.native_principal_kind
   AND r.principal_id=c.native_principal_id AND r.command_kind=c.native_command_kind
   AND r.idempotency_key=c.native_receipt_key AND r.transaction_id=c.recovery_transaction_id
   AND r.epoch=c.recovery_epoch AND r.position=c.recovery_position AND r.request_digest=c.native_request_digest
   AND r.payload_state='minimized' AND r.response='null'::jsonb FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'identity retention recovery receipt remains' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM core.outbox o WHERE o.partition_no=c.partition_no AND o.epoch=c.recovery_epoch
   AND o.position=c.recovery_position AND o.event_seq=0 AND o.event_count=1
   AND o.type=c.expected_event_types[1] AND o.payload_state='minimized' AND o.data='{}'::jsonb AND o.subject IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'identity retention recovery event remains' USING ERRCODE='23514'; END IF;
 SELECT position INTO effects_position FROM core.consumer_checkpoint WHERE partition_no=c.partition_no
   AND consumer='effects' AND position>=c.recovery_position FOR SHARE;
 IF effects_position IS NULL THEN RAISE EXCEPTION 'identity retention recovery effects pending' USING ERRCODE='23514'; END IF;
 expected_workflow:='fx:'||c.recovery_epoch||':'||c.partition_no||':'||c.recovery_position||':0:account_discovery_redrive';
 FOR receiver IN SELECT consumer,workflow_id,state FROM core.history_event_consumer
   WHERE partition_no=c.partition_no AND position=c.recovery_position AND event_seq=0
   ORDER BY consumer LIMIT 33 FOR SHARE
 LOOP
   receiver_count:=receiver_count+1;
   IF receiver_count>32 OR receiver.consumer<>'account_discovery_redrive' OR
      receiver.workflow_id<>expected_workflow OR receiver.state<>'completed' THEN
     RAISE EXCEPTION 'identity retention recovery effect consumer unknown' USING ERRCODE='23514'; END IF;
 END LOOP;
 IF receiver_count<>1 THEN RAISE EXCEPTION 'identity retention recovery effect consumer unavailable' USING ERRCODE='23514'; END IF;
 FOR h IN SELECT * FROM core.agent_identity_history_copy WHERE partition_no=c.partition_no
   AND source_route=c.source_route AND source_account_id=c.source_account_id AND source_direction=c.source_direction
   AND source_receipt_id=c.source_receipt_id AND source_digest=c.source_digest
   AND source_epoch=c.recovery_epoch AND source_position=c.recovery_position
   AND source_transaction_id=c.recovery_transaction_id ORDER BY artifact_type,locator LIMIT 3 FOR SHARE
 LOOP
   n:=n+1;
   IF n>2 OR h.receiver_epoch<>c.receiver_epoch OR h.domain_generation<>c.domain_generation OR
      NOT h.locator=ANY(c.expected_locators) THEN
     RAISE EXCEPTION 'identity retention recovery serializer cut changed' USING ERRCODE='23514'; END IF;
   SELECT jsonb_agg(jsonb_build_array(account_route,account_id::text,roles) ORDER BY account_route,account_id),
     count(*),bool_and(minimizer_version=1),
     sha256(convert_to(replace(json_agg(json_build_array(account_route,account_id,roles)
       ORDER BY account_route,account_id)::text,' ',''),'UTF8'))
     INTO actual_accounts,role_count,supported_roles,role_hash FROM (
       SELECT account_route,account_id,roles,minimizer_version FROM core.history_locator
       WHERE partition_no=c.partition_no AND artifact_type=h.artifact_type AND locator=h.locator
       ORDER BY account_route,account_id LIMIT 65 FOR SHARE
     ) scope;
   IF role_count NOT BETWEEN 1 AND 64 OR supported_roles IS DISTINCT FROM true OR
      actual_accounts IS DISTINCT FROM c.expected_accounts THEN
     RAISE EXCEPTION 'identity retention recovery roles changed' USING ERRCODE='23514'; END IF;
   PERFORM 1 FROM core.history_receiving_proof p JOIN core.history_locator l
     ON l.partition_no=p.partition_no AND l.account_route=p.account_route AND l.account_id=p.account_id
       AND l.artifact_type=p.artifact_type AND l.locator=p.locator
     JOIN core.history_seal s ON s.partition_no=l.partition_no AND s.account_route=l.account_route AND s.account_id=l.account_id
     WHERE p.partition_no=c.partition_no AND p.account_route=(b->>'accountRoute')::integer
       AND p.account_id=erased AND p.artifact_type=h.artifact_type AND p.locator=h.locator
       AND p.role_digest=role_hash AND p.barrier_version=(b->>'version')::integer AND p.barrier_at=b->>'at'
       AND p.partition_epoch=c.receiver_epoch AND l.state='minimized' AND l.proof_barrier=erased
       AND l.minimizer_version=1 AND s.phase<>'open' AND s.barrier_id=erased FOR SHARE OF p,l,s;
   IF NOT FOUND THEN RAISE EXCEPTION 'identity retention recovery receiving copy pending' USING ERRCODE='23514'; END IF;
 END LOOP;
 IF n<>2 THEN RAISE EXCEPTION 'identity retention recovery cut incomplete' USING ERRCODE='23514'; END IF;
 -- Search owns current discovery enrollment. A checkpoint or a population scan does
 -- not prove its current generation set or same-home closure; keep this transition pending
 -- until History/Work supplies that released-owner observation and final verification.
 RAISE EXCEPTION 'identity retention recovery discovery owner unavailable' USING ERRCODE='23514';
END $$;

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
       ORDER BY account_route,account_id)::text,' ',''),'UTF8')),count(*),bool_and(minimizer_version=1)
       INTO role_hash,k,supported_roles FROM (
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
 PERFORM access.check_agent_identity_recovery_retention(i,p_role,b,erased);
END $$;

CREATE FUNCTION access.guard_agent_identity_intent() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE role text; erased uuid; i access.agent_identity_intent; a access.agent_identity_recovery;
BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'Account identity source requires receiving erasure custody' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='agent_identity_recovery' THEN
   SELECT * INTO STRICT i FROM access.agent_identity_intent WHERE route=OLD.route AND account_id=OLD.account_id
     AND direction=OLD.direction AND receipt_id=OLD.receipt_id FOR SHARE;
   SELECT history_authority->'reference'->>'erasedRole',
     (history_authority->'reference'->'barrier'->>'accountId')::uuid INTO role,erased
     FROM core.agent_identity_work WHERE source_key=i.delivery_key FOR SHARE;
   PERFORM access.check_agent_identity_retention(i,role);
   IF (to_jsonb(NEW)-ARRAY['requested_by','decided_by','original_source','original_source_minimized']) IS DISTINCT FROM
      (to_jsonb(OLD)-ARRAY['requested_by','decided_by','original_source','original_source_minimized']) OR
      NEW.requested_by IS DISTINCT FROM (CASE WHEN OLD.requested_by=erased THEN NULL ELSE OLD.requested_by END) OR
      NEW.decided_by IS DISTINCT FROM (CASE WHEN OLD.decided_by=erased THEN NULL ELSE OLD.decided_by END) OR
      NEW.original_source IS DISTINCT FROM (CASE WHEN role='subject' AND OLD.original_source IS NOT NULL
        THEN access.agent_identity_recovery_skeleton(OLD.original_source) ELSE OLD.original_source END) OR
      NEW.original_source_minimized IS DISTINCT FROM
        (OLD.original_source_minimized OR (role='subject' AND OLD.original_source IS NOT NULL)) THEN
     RAISE EXCEPTION 'identity recovery may minimize only the erased role' USING ERRCODE='23514'; END IF;
   RETURN NEW;
 END IF;
 IF TG_TABLE_NAME<>'agent_identity_intent' THEN
   RAISE EXCEPTION 'Account identity source requires receiving erasure custody' USING ERRCODE='23514'; END IF;
 IF (to_jsonb(NEW)-ARRAY['requested_by','decided_by','reason','intent','minimized']) IS DISTINCT FROM
    (to_jsonb(OLD)-ARRAY['requested_by','decided_by','reason','intent','minimized']) THEN
   RAISE EXCEPTION 'Immutable account identity source' USING ERRCODE='23514'; END IF;
 SELECT history_authority->'reference'->>'erasedRole',
   (history_authority->'reference'->'barrier'->>'accountId')::uuid INTO role,erased
   FROM core.agent_identity_work WHERE source_key=OLD.delivery_key FOR SHARE;
 PERFORM access.check_agent_identity_retention(OLD,role);
 SELECT * INTO a FROM access.agent_identity_recovery WHERE route=OLD.route AND account_id=OLD.account_id
   AND direction=OLD.direction AND receipt_id=OLD.receipt_id FOR SHARE;
 IF FOUND AND ((role='subject' AND a.original_source IS NOT NULL AND NOT a.original_source_minimized) OR
    (role='requester' AND a.requested_by IS NOT NULL) OR (role='decider' AND a.decided_by IS NOT NULL)) THEN
   RAISE EXCEPTION 'identity recovery role transition is incomplete' USING ERRCODE='23514'; END IF;
 IF NEW.requested_by IS DISTINCT FROM (CASE WHEN OLD.requested_by=erased THEN NULL ELSE OLD.requested_by END) OR
    NEW.decided_by IS DISTINCT FROM (CASE WHEN OLD.decided_by=erased THEN NULL ELSE OLD.decided_by END) OR
    NEW.reason IS DISTINCT FROM (CASE WHEN OLD.decided_by=erased THEN NULL ELSE OLD.reason END) OR
    NEW.minimized IS DISTINCT FROM (OLD.minimized OR role='subject') OR
    NEW.intent IS DISTINCT FROM (CASE WHEN role='subject' THEN '{}'::jsonb ELSE OLD.intent END) THEN
   RAISE EXCEPTION 'identity retention may minimize only the erased personal role' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION access.guard_agent_identity_recovery_insert() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NEW.original_source_minimized THEN
   RAISE EXCEPTION 'New recovery source cannot claim prior minimization' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION access.validate_identity_reversal_settlement() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
 component jsonb;
 receiving jsonb;
 technical access.agent_identity_technical_source%ROWTYPE;
 idx integer;
BEGIN
 IF NEW.transaction_id::text IS DISTINCT FROM current_setting('access.identity_reversal_transaction',true)
  OR NOT EXISTS(SELECT 1 FROM core.receipt c JOIN core.outbox o
    ON (o.partition_no,o.epoch,o.position)=(c.partition_no,c.epoch,c.position)
   JOIN core.partition p ON p.partition_no=c.partition_no
   CROSS JOIN core.history_family_domain d
   WHERE c.partition_no=NEW.partition_no AND c.transaction_id=NEW.transaction_id
    AND c.command_kind='access.agent-verification.reversed' AND c.idempotency_key=NEW.native_receipt_key
    AND c.principal_kind='account' AND c.epoch=NEW.owner_epoch AND c.position=NEW.position
    AND c.xmin::text=pg_current_xact_id()::text AND o.xmin=c.xmin
    AND o.type='com.rezics.access.agent-verification.reversed.v1' AND o.event_seq=0
    AND o.subject=NEW.account_id::text
    AND o.data->>'receiptId'=NEW.reversal_receipt_id::text
    AND o.data->>'verificationReceiptId'=NEW.verification_receipt_id::text
    AND o.data->>'accountId'=NEW.account_id::text
    AND o.data->>'requestedBy'=c.principal_id::text
    AND p.epoch=NEW.owner_epoch AND p.position=NEW.position AND p.write_state='active'
    AND p.moved_to IS NULL AND d.singleton AND d.generation=NEW.domain_generation) THEN
  RAISE EXCEPTION 'Account reversal settlement lacks its original atomic terminal command' USING ERRCODE='23514';
 END IF;
 FOR idx IN 0..1 LOOP
  component := CASE WHEN idx=0 THEN NEW.verified ELSE NEW.reversed END;
  receiving := NEW.receivers->idx;
  SELECT t.* INTO technical FROM access.agent_identity_technical_source t
   JOIN core.agent_identity_inventory i ON i.partition_no=t.source_partition
    AND (i.source_route,i.source_account_id,i.source_direction,i.source_receipt_id)=
        (t.route,t.account_id,t.direction,t.receipt_id)
    AND (i.source_digest,i.source_epoch,i.source_position,i.source_transaction_id)=
        (t.source_digest,t.source_epoch,t.source_position,t.source_transaction_id)
    AND i.domain_generation=t.domain_generation AND i.receiver_epoch=NEW.owner_epoch
    AND i.state='sealed' AND i.native_writer_state='closed'
   JOIN dbos.workflow_writer_fence_domain r ON r.singleton AND r.restore_generation=i.restore_generation
   WHERE t.route=NEW.route AND t.account_id=NEW.account_id
    AND t.direction=CASE WHEN idx=0 THEN 'account-agent.verify' ELSE 'account-agent.unverify' END
    AND t.receipt_id=CASE WHEN idx=0 THEN NEW.verification_receipt_id ELSE NEW.reversal_receipt_id END
    AND r.restore_generation::text=component->>'restoreGeneration'
   FOR SHARE OF t,i,r;
  IF NOT FOUND OR technical.source_digest IS DISTINCT FROM component->>'digest'
   OR jsonb_build_object('partition',technical.source_partition,'epoch',technical.source_epoch,
     'position',technical.source_position::text,'transactionId',technical.source_transaction_id)
       IS DISTINCT FROM component->'source'
   OR jsonb_build_object('partition',technical.source_partition,'epoch',technical.receiving_epoch,
     'position',technical.receiving_position::text,'transactionId',technical.receiving_transaction_id)
       IS DISTINCT FROM receiving
   OR technical.receiving_epoch<>NEW.owner_epoch
   OR NOT EXISTS(SELECT 1 FROM semantic.identity_epoch_receipt_binding b
    JOIN semantic.identity_epoch_receipt_claim c USING(partition_no,receipt_key,generation)
    JOIN semantic.identity_epoch_receipt_claim_commit k USING(partition_no,receipt_key,generation)
    JOIN semantic.identity_epoch_native_commit n ON n.partition_no=k.partition_no
     AND n.transaction_id=k.transaction_id AND n.purpose='admission' AND n.xmin=k.xmin AND c.xmin=k.xmin
    JOIN semantic.identity_epoch_native_commit u ON u.partition_no=b.partition_no
     AND u.transaction_id=b.consumer_undo_transaction_id AND u.purpose='admission'
    JOIN core.partition p ON p.partition_no=b.partition_no AND p.epoch=n.epoch AND p.epoch=u.epoch
     AND p.position>=n.position AND p.position>=u.position AND p.write_state='active' AND p.moved_to IS NULL
    WHERE b.partition_no=NEW.partition_no AND c.receipt=component->'receipt'
     AND b.receipt_key='[' || to_json(component->'receipt'->>'kind')::text || ',' ||
      to_json(component->'receipt'->>'account')::text || ',' || to_json(component->'receipt'->>'receipt')::text || ']'
     AND b.state='accepted' AND b.intent_digest=technical.source_digest AND c.intent_digest=b.intent_digest
     AND c.intent=technical.intent AND b.accepted_job=c.job_id AND b.accepted_epoch=c.job_epoch
     AND c.job_id=technical.accepted_job_id AND c.job_epoch=technical.accepted_job_epoch
     AND c.generation=technical.binding_generation AND k.transaction_id=technical.binding_transaction_id
     AND c.transaction_id=k.transaction_id AND p.epoch=technical.source_epoch
     AND jsonb_build_object('generation',c.generation::text,'transactionId',k.transaction_id,
       'home',c.job_home,'scope',c.scope_digest,'sources',c.sources,
       'job',jsonb_build_object('jobId',c.job_id,'epoch',c.job_epoch::text))=component->'binding'
     AND b.consumer_undo_generation::text=component->>'undoGeneration') THEN
   RAISE EXCEPTION 'Account reversal settlement lacks exact original accepted input/receiver' USING ERRCODE='23514';
  END IF;
 END LOOP;
 -- The independently accepted reversal names the verification's original accepted
 -- job as undo, never its own job. No caller flags or terminal-list inference.
 IF NOT EXISTS(SELECT 1 FROM access.agent_identity_technical_source r
  WHERE r.route=NEW.route AND r.account_id=NEW.account_id AND r.direction='account-agent.unverify'
   AND r.receipt_id=NEW.reversal_receipt_id AND r.intent->>'verificationReceipt'=NEW.verification_receipt_id::text
   AND r.intent->'undoJob'=NEW.verified->'binding'->'job'
   AND r.intent->'undoJob' IS DISTINCT FROM NEW.reversed->'binding'->'job') THEN
  RAISE EXCEPTION 'Account reversal settlement substituted the original undo job' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;

CREATE TABLE access.agent_identity_recovery (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    direction text NOT NULL,
    receipt_id uuid NOT NULL,
    requested_by uuid,
    decided_by uuid,
    source_partition integer NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    source_transaction_id uuid NOT NULL,
    intent_digest text NOT NULL,
    verification_intent_digest text,
    recovery_transaction_id uuid NOT NULL,
    recovery_epoch integer NOT NULL,
    recovery_position bigint NOT NULL,
    recovery_receipt_key text NOT NULL,
    original_source jsonb,
    recovery_digest text,
    original_source_minimized boolean DEFAULT false NOT NULL,
    CONSTRAINT agent_identity_recovery_check CHECK ((source_partition = (route / 16))),
    CONSTRAINT agent_identity_recovery_check1 CHECK (((direction <> 'account-agent.unverify'::text) OR (source_transaction_id = receipt_id))),
    CONSTRAINT agent_identity_recovery_check2 CHECK ((recovery_transaction_id <> source_transaction_id)),
    CONSTRAINT agent_identity_recovery_check3 CHECK ((recovery_epoch = source_epoch)),
    CONSTRAINT agent_identity_recovery_check4 CHECK ((recovery_position > source_position)),
    CONSTRAINT agent_identity_recovery_check5 CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT agent_identity_recovery_check6 CHECK (((original_source IS NOT NULL) OR ((direction = 'account-agent.unverify'::text) AND (verification_intent_digest IS NOT NULL) AND (recovery_digest IS NULL)))),
    CONSTRAINT agent_identity_recovery_check7 CHECK (((original_source IS NULL) = (recovery_digest IS NULL))),
    CONSTRAINT agent_identity_recovery_direction_check CHECK ((direction = ANY (ARRAY['account-agent.verify'::text, 'account-agent.unverify'::text]))),
    CONSTRAINT agent_identity_recovery_intent_digest_check CHECK ((intent_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT agent_identity_recovery_recovery_digest_check CHECK ((recovery_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT agent_identity_recovery_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT agent_identity_recovery_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT agent_identity_recovery_verification_intent_digest_check CHECK ((verification_intent_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT agent_identity_recovery_pkey PRIMARY KEY (route, account_id, direction, receipt_id)
);

CREATE TABLE access.agent_identity_reversal_settlement (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    reversal_receipt_id uuid NOT NULL,
    verification_receipt_id uuid CONSTRAINT agent_identity_reversal_settle_verification_receipt_id_not_null NOT NULL,
    verified jsonb NOT NULL,
    reversed jsonb NOT NULL,
    receivers jsonb NOT NULL,
    partition_no integer NOT NULL,
    owner_epoch integer NOT NULL,
    "position" bigint NOT NULL,
    domain_generation bigint NOT NULL,
    transaction_id uuid NOT NULL,
    native_receipt_key text NOT NULL,
    CONSTRAINT agent_identity_reversal_settlement_check CHECK ((partition_no = (route / 16))),
    CONSTRAINT agent_identity_reversal_settlement_check1 CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT agent_identity_reversal_settlement_check2 CHECK ((reversal_receipt_id <> verification_receipt_id)),
    CONSTRAINT agent_identity_reversal_settlement_check3 CHECK (((verified -> 'receipt'::text) = jsonb_build_object('kind', 'account-agent.verify', 'account', account_id, 'receipt', verification_receipt_id))),
    CONSTRAINT agent_identity_reversal_settlement_check4 CHECK (((reversed -> 'receipt'::text) = jsonb_build_object('kind', 'account-agent.unverify', 'account', account_id, 'receipt', reversal_receipt_id))),
    CONSTRAINT agent_identity_reversal_settlement_domain_generation_check CHECK ((domain_generation > 0)),
    CONSTRAINT agent_identity_reversal_settlement_native_receipt_key_check CHECK ((octet_length(native_receipt_key) <= 255)),
    CONSTRAINT agent_identity_reversal_settlement_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT agent_identity_reversal_settlement_position_check CHECK (("position" > 0)),
    CONSTRAINT agent_identity_reversal_settlement_receivers_check CHECK (((jsonb_typeof(receivers) = 'array'::text) AND (jsonb_array_length(receivers) = 2) AND (octet_length((receivers)::text) <= 1024))),
    CONSTRAINT agent_identity_reversal_settlement_reversed_check CHECK (((jsonb_typeof(reversed) = 'object'::text) AND (octet_length((reversed)::text) <= 8192))),
    CONSTRAINT agent_identity_reversal_settlement_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT agent_identity_reversal_settlement_verified_check CHECK (((jsonb_typeof(verified) = 'object'::text) AND (octet_length((verified)::text) <= 8192))),
    CONSTRAINT agent_identity_reversal_settl_route_account_id_verification_key UNIQUE (route, account_id, verification_receipt_id),
    CONSTRAINT agent_identity_reversal_settlement_pkey PRIMARY KEY (route, account_id, reversal_receipt_id)
);

-- Indexes
CREATE INDEX account_discovery_registration_head ON access.account (((route >> 4)), discovery_revision) WHERE (discovery_registration_parent IS NOT NULL);

CREATE INDEX erasure_agent_identity_recovery_account_id ON access.agent_identity_recovery (account_id, route, direction, receipt_id);

CREATE INDEX erasure_agent_identity_recovery_decided_by ON access.agent_identity_recovery (decided_by, route, account_id, direction, receipt_id);

CREATE INDEX erasure_agent_identity_recovery_requested_by ON access.agent_identity_recovery (requested_by, route, account_id, direction, receipt_id);

CREATE INDEX erasure_agent_identity_reversal_settlement_account ON access.agent_identity_reversal_settlement (account_id, route, reversal_receipt_id);

CREATE INDEX erasure_retained_rank_birth ON access.erasure_acknowledgement (route, account_id) WHERE (retained <> '[]'::jsonb);

CREATE INDEX erasure_uncompleted_rank_birth ON access.erasure (route, account_id) WHERE (completed_at IS NULL);

CREATE INDEX handle_claim_discovery_registration_head ON access.handle_claim (((route >> 4)), discovery_revision) WHERE (discovery_registration_parent IS NOT NULL);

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

CREATE TRIGGER agent_identity_recovery_insert_guard BEFORE INSERT ON access.agent_identity_recovery
    FOR EACH ROW EXECUTE FUNCTION access.guard_agent_identity_recovery_insert();

ALTER TABLE access.agent_identity_recovery ENABLE ALWAYS TRIGGER agent_identity_recovery_insert_guard;

CREATE CONSTRAINT TRIGGER agent_identity_recovery_native_commit AFTER INSERT ON access.agent_identity_recovery DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION access.validate_agent_identity_recovery();

CREATE TRIGGER identity_reversal_settlement_immutable BEFORE DELETE OR UPDATE ON access.agent_identity_reversal_settlement
    FOR EACH ROW EXECUTE FUNCTION access.guard_identity_technical_source();

CREATE CONSTRAINT TRIGGER identity_reversal_settlement_native_commit AFTER INSERT ON access.agent_identity_reversal_settlement DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION access.validate_identity_reversal_settlement();

CREATE TRIGGER identity_reversal_settlement_no_truncate BEFORE TRUNCATE ON access.agent_identity_reversal_settlement
    FOR EACH STATEMENT EXECUTE FUNCTION access.guard_identity_technical_source();

-- Foreign keys
ALTER TABLE access.agent_identity_recovery
    ADD CONSTRAINT agent_identity_recovery_route_account_id_direction_receipt_fkey
    FOREIGN KEY (route, account_id, direction, receipt_id)
    REFERENCES access.agent_identity_intent(route, account_id, direction, receipt_id);

-- Only homes with an unfinished page or failure retain lag. Scanning a
-- home never advances the actual Platform epoch or revision.
CREATE TABLE access.main_lifecycle_lag (
    partition_no integer NOT NULL,
    pending_since timestamp with time zone NOT NULL,
    stalled_since timestamp with time zone NOT NULL,
    retry_at timestamp with time zone,
    PRIMARY KEY (partition_no),
    CHECK (((partition_no >= 0) AND (partition_no <= 4095)))
);

CREATE TABLE access.main_lifecycle_scan (
    partition_no integer NOT NULL,
    visit bigint NOT NULL,
    started_at timestamp with time zone,
    last_sweep_at timestamp with time zone,
    max_sweep_ms double precision NOT NULL,
    PRIMARY KEY (partition_no),
    CHECK ((partition_no = 0))
);

INSERT INTO access.main_lifecycle_scan (partition_no, visit, max_sweep_ms) VALUES (0, 0, 0);

-- Local progress only. Platform's discovery revisions never authorize a request.
CREATE TABLE access.main_lifecycle_checkpoint (
    partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
    source_epoch integer NOT NULL CHECK (source_epoch > 0),
    revision bigint NOT NULL CHECK (revision > 0),
    PRIMARY KEY (partition_no)
);

-- A projected batch has no actor receipt. Retain its exact outbox coordinates
-- and private source checkpoint independently of subsequent account changes.
CREATE TABLE access.main_lifecycle_delivery (
    partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
    position bigint NOT NULL CHECK (position > 0),
    epoch integer NOT NULL CHECK (epoch > 0),
    source_epoch integer NOT NULL CHECK (source_epoch > 0),
    revision bigint NOT NULL CHECK (revision > 0),
    event_count integer NOT NULL CHECK (event_count BETWEEN 1 AND 32),
    obligation_ordinal bigint CHECK (obligation_ordinal > 0),
    PRIMARY KEY (partition_no, position),
    UNIQUE (partition_no, obligation_ordinal),
    UNIQUE (partition_no, source_epoch, revision)
);

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'The initial database baseline cannot be rolled back';
END $$;
