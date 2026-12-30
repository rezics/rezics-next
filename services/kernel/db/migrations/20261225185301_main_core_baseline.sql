-- migrate:up
-- Subject retention and publication on Main only.

-- Resolve SQL function bodies after their tables and peer routines are installed.
SET LOCAL check_function_bodies = false;

CREATE TABLE core.subject_cleanup_v1 (
    home integer NOT NULL,
    owner_epoch integer NOT NULL,
    home_generation uuid NOT NULL,
    restore_generation uuid NOT NULL,
    command_through bigint NOT NULL,
    privacy_through bigint NOT NULL,
    scan_revision bigint,
    after_birth bigint,
    command_min bigint,
    privacy_min bigint,
    CONSTRAINT subject_cleanup_v1_command_through_check CHECK ((command_through >= 0)),
    CONSTRAINT subject_cleanup_v1_home_check CHECK ((home BETWEEN 0 AND 4095)),
    CONSTRAINT subject_cleanup_v1_privacy_through_check CHECK ((privacy_through >= 0)),
    CONSTRAINT subject_cleanup_v1_pkey PRIMARY KEY (home)
);

CREATE FUNCTION core.advance_subject_cleanup_v1(wanted_home integer) RETURNS core.subject_cleanup_v1
    LANGUAGE plpgsql
    AS $$
DECLARE d core.subject_retention_domain; h record; c core.subject_cleanup_v1;
  m record; cut jsonb; last_birth bigint; cmd bigint; priv bigint;
BEGIN
  SELECT * INTO STRICT d FROM core.subject_retention_domain WHERE singleton FOR UPDATE;
  SELECT * INTO STRICT h FROM core.subject_retention_heads_v1(wanted_home);
  SELECT * INTO c FROM core.subject_cleanup_v1 WHERE home=wanted_home;
  IF FOUND AND ((c.owner_epoch,c.home_generation,c.restore_generation)<>(h.epoch,h.generation,h.restore)
      OR c.command_through>h.command_base OR c.privacy_through>h.privacy_base) THEN
    RAISE EXCEPTION 'Cleanup lineage or position changed'; END IF;
  IF c.scan_revision=d.revision THEN
    last_birth:=c.after_birth; cmd:=least(c.command_min,h.command_base); priv:=least(c.privacy_min,h.privacy_base);
  ELSE
    last_birth:=0; cmd:=h.command_base; priv:=h.privacy_base;
  END IF;
  FOR m IN SELECT birth,registration_generation,restore_generation FROM core.subject_subscription_v1
    WHERE birth>last_birth ORDER BY birth LIMIT 32 LOOP
    SELECT p.cuts->(wanted_home-p.first_home) INTO cut FROM core.subject_retention_page_v1 p
      WHERE p.birth=m.birth AND p.first_home<=wanted_home ORDER BY p.first_home DESC LIMIT 1;
    IF (m.registration_generation,m.restore_generation)<>(d.registration_generation,h.restore)
       OR (cut->>'home',cut->>'epoch',cut->>'generation') IS DISTINCT FROM
          (wanted_home::text,h.epoch::text,h.generation::text)
       OR (cut->>'command')::bigint>h.command_base OR (cut->>'privacy')::bigint>h.privacy_base THEN RETURN NULL; END IF;
    cmd:=least(cmd,(cut->>'command')::bigint); priv:=least(priv,(cut->>'privacy')::bigint);
    last_birth:=m.birth;
  END LOOP;
  IF last_birth=d.revision THEN
    -- A live key can still need the joined command/write-basis tuple. Until
    -- privacy has a durable disposition, hold both grants at their previous
    -- values. The existing partial home index answers this with one seek.
    IF EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE partition_no=wanted_home AND live) THEN
      cmd:=least(cmd,coalesce(c.command_through,0));
      priv:=least(priv,coalesce(c.privacy_through,0));
    END IF;
    -- Existing consumers still decide whether the specific record is disposable.
    SELECT least(cmd,(SELECT position FROM core.consumer_checkpoint WHERE partition_no=wanted_home
      ORDER BY position LIMIT 1)),
      least(priv,(SELECT source_position FROM semantic.public_filter_home_enrollment WHERE partition_no=wanted_home
      ORDER BY source_position LIMIT 1)) INTO cmd,priv;
    IF cmd<coalesce(c.command_through,0) OR priv<coalesce(c.privacy_through,0) THEN
      RAISE EXCEPTION 'Original base regressed behind issued permission'; END IF;
    IF (cmd,priv)=(c.command_through,c.privacy_through) AND c.scan_revision IS NULL THEN RETURN c; END IF;
  END IF;
  INSERT INTO core.subject_cleanup_v1 VALUES(wanted_home,h.epoch,h.generation,h.restore,
    CASE WHEN last_birth=d.revision THEN cmd ELSE coalesce(c.command_through,0) END,
    CASE WHEN last_birth=d.revision THEN priv ELSE coalesce(c.privacy_through,0) END,
    CASE WHEN last_birth<>d.revision THEN d.revision END,CASE WHEN last_birth<>d.revision THEN last_birth END,
    CASE WHEN last_birth<>d.revision THEN cmd END,CASE WHEN last_birth<>d.revision THEN priv END)
  ON CONFLICT(home) DO UPDATE SET command_through=excluded.command_through,privacy_through=excluded.privacy_through,
    scan_revision=excluded.scan_revision,after_birth=excluded.after_birth,
    command_min=excluded.command_min,privacy_min=excluded.privacy_min RETURNING * INTO c;
  IF c.scan_revision IS NOT NULL THEN RETURN NULL; END IF;
  RETURN c;
END $$;

CREATE FUNCTION core.agent_identity_inventory_copy_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE i core.agent_identity_inventory; s access.agent_identity_intent;
 a access.agent_identity_recovery; expected bytea;
BEGIN
 SELECT * INTO s FROM access.agent_identity_intent
 WHERE route=NEW.source_route AND account_id=NEW.source_account_id
   AND direction=NEW.source_direction AND receipt_id=NEW.source_receipt_id
   AND source_partition=NEW.partition_no AND intent_digest=NEW.source_digest
   AND xmin::text=pg_current_xact_id()::text FOR SHARE;
 IF FOUND THEN
   SELECT * INTO a FROM access.agent_identity_recovery
   WHERE route=s.route AND account_id=s.account_id AND direction=s.direction AND receipt_id=s.receipt_id
     AND (source_partition,recovery_epoch,recovery_position,recovery_transaction_id)=
       (NEW.partition_no,NEW.source_epoch,NEW.source_position,NEW.source_transaction_id)
     AND xmin::text=pg_current_xact_id()::text FOR SHARE;
   IF FOUND AND access.agent_identity_recovery_valid(s) THEN
     IF NEW.artifact_type='command-receipt/v1' THEN
       expected:=decode('0101','hex') || substring(int4send(NEW.partition_no) from 3 for 2) || decode('01','hex') ||
         uuid_send(a.requested_by) || int4send(7) ||
         substring(int4send(split_part(a.recovery_receipt_key,'.',2)::integer) from 3 for 2) ||
         decode(translate(split_part(a.recovery_receipt_key,'.',3),'-_','+/') || '=', 'base64');
     ELSIF NEW.artifact_type='outbox-event/v1' THEN
       expected:=decode('0102','hex') || substring(int4send(NEW.partition_no) from 3 for 2) ||
         int8send(NEW.source_position) || decode('0000','hex');
       PERFORM 1 FROM core.outbox o WHERE o.partition_no=NEW.partition_no AND o.epoch=NEW.source_epoch
         AND o.position=NEW.source_position AND o.event_seq=0 AND o.event_count=1
         AND o.type='com.rezics.access.account-updated.v1' AND o.subject=s.account_id::text
         AND o.data=jsonb_build_object('accountId',s.account_id::text) AND o.payload_state='present'
         AND o.xmin::text=pg_current_xact_id()::text;
       IF NOT FOUND THEN
         RAISE EXCEPTION 'Recovery copy lacks its actual account wakeup' USING ERRCODE='23514';
       END IF;
     END IF;
     IF expected IS NULL OR NEW.locator IS DISTINCT FROM expected THEN
       RAISE EXCEPTION 'Recovery copy lacks its actual native codec' USING ERRCODE='23514';
     END IF;
     RETURN NEW;
   END IF;
 END IF;
 -- Retain the exact original-writer admission rule for every other producer.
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

CREATE FUNCTION core.agent_identity_recovery_copy_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE a access.agent_identity_recovery; i core.agent_identity_recovery_inventory; expected bytea;
 actual_accounts jsonb; role_count integer;
BEGIN
 SELECT * INTO a FROM access.agent_identity_recovery WHERE route=NEW.source_route
   AND account_id=NEW.source_account_id AND direction=NEW.source_direction AND receipt_id=NEW.source_receipt_id
   AND xmin::text=pg_current_xact_id()::text FOR SHARE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF (a.source_partition,a.intent_digest,a.recovery_epoch,a.recovery_position,a.recovery_transaction_id)
    IS DISTINCT FROM (NEW.partition_no,NEW.source_digest,NEW.source_epoch,NEW.source_position,NEW.source_transaction_id) THEN
   RAISE EXCEPTION 'Recovery identity copy has a foreign recovery tuple' USING ERRCODE='23514'; END IF;
 SELECT * INTO i FROM core.agent_identity_recovery_inventory WHERE partition_no=NEW.partition_no
   AND source_route=NEW.source_route AND source_account_id=NEW.source_account_id
   AND source_direction=NEW.source_direction AND source_receipt_id=NEW.source_receipt_id
   AND recovery_epoch=NEW.source_epoch AND recovery_position=NEW.source_position
   AND recovery_transaction_id=NEW.source_transaction_id AND state='declared'
   AND native_writer_state='open' AND xmin::text=pg_current_xact_id()::text FOR SHARE;
 IF NOT FOUND OR i.source_digest<>NEW.source_digest OR i.receiver_epoch<>NEW.receiver_epoch OR
    i.domain_generation<>NEW.domain_generation OR i.native_command_kind<>'access.agent-identity.recover' OR
    i.native_principal_id<>a.requested_by OR i.native_receipt_key<>a.recovery_receipt_key THEN
   RAISE EXCEPTION 'Recovery identity copy requires its exact native cut declaration' USING ERRCODE='23514'; END IF;
 IF NEW.artifact_type='command-receipt/v1' THEN
   expected:=decode('0101','hex')||substring(int4send(i.partition_no) from 3 for 2)||decode('01','hex')||
     uuid_send(i.native_principal_id)||int4send(7)||
     substring(int4send(split_part(i.native_receipt_key,'.',2)::integer) from 3 for 2)||
     decode(translate(split_part(i.native_receipt_key,'.',3),'-_','+/')||'=','base64');
 ELSIF NEW.artifact_type='outbox-event/v1' THEN
   expected:=decode('0102','hex')||substring(int4send(i.partition_no) from 3 for 2)||
     int8send(i.recovery_position)||decode('0000','hex');
 ELSE
   RAISE EXCEPTION 'Recovery identity copy artifact type unavailable' USING ERRCODE='23514';
 END IF;
 IF NEW.locator IS DISTINCT FROM expected THEN
   RAISE EXCEPTION 'Recovery identity copy locator differs from its actual serializer' USING ERRCODE='23514'; END IF;
 SELECT jsonb_agg(jsonb_build_array(account_route,account_id::text,roles) ORDER BY account_route,account_id),count(*)
   INTO actual_accounts,role_count FROM (
     SELECT account_route,account_id,roles,minimizer_version FROM core.history_locator
     WHERE partition_no=NEW.partition_no AND artifact_type=NEW.artifact_type AND locator=NEW.locator
     ORDER BY account_route,account_id LIMIT 65 FOR SHARE
   ) scope;
 IF role_count NOT BETWEEN 1 AND 64 OR actual_accounts IS DISTINCT FROM i.expected_accounts OR
    EXISTS (SELECT 1 FROM core.history_locator WHERE partition_no=NEW.partition_no
      AND artifact_type=NEW.artifact_type AND locator=NEW.locator AND minimizer_version<>1) THEN
   RAISE EXCEPTION 'Recovery identity copy role manifest differs from its serializer scope' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION core.agent_identity_recovery_inventory_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE a access.agent_identity_recovery; r core.receipt; declared_xmin text;
BEGIN
 IF TG_OP='DELETE' THEN
   RAISE EXCEPTION 'Recovery identity inventory is permanent' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
   IF NEW.state<>'declared' OR NEW.generation<>1 OR NEW.native_writer_state<>'open' OR NEW.expected_locators IS NOT NULL OR
      NEW.expected_event_types IS NOT NULL THEN
     RAISE EXCEPTION 'Recovery identity inventory requires its declaration phase' USING ERRCODE='23514'; END IF;
   SELECT * INTO a FROM access.agent_identity_recovery WHERE route=NEW.source_route
     AND account_id=NEW.source_account_id AND direction=NEW.source_direction AND receipt_id=NEW.source_receipt_id
     AND source_partition=NEW.partition_no AND intent_digest=NEW.source_digest
     AND recovery_epoch=NEW.recovery_epoch AND recovery_position=NEW.recovery_position
     AND recovery_transaction_id=NEW.recovery_transaction_id AND xmin::text=pg_current_xact_id()::text FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Recovery identity inventory requires its actual Access writer' USING ERRCODE='23514'; END IF;
   SELECT * INTO r FROM core.receipt WHERE partition_no=NEW.partition_no AND principal_kind=NEW.native_principal_kind
     AND principal_id=NEW.native_principal_id AND command_kind=NEW.native_command_kind
     AND idempotency_key=NEW.native_receipt_key AND transaction_id=NEW.recovery_transaction_id
     AND epoch=NEW.recovery_epoch AND position=NEW.recovery_position AND payload_state='present'
     AND request_digest=NEW.native_request_digest AND xmin::text=pg_current_xact_id()::text FOR SHARE;
   IF NOT FOUND OR NEW.native_receipt_key<>a.recovery_receipt_key OR NEW.native_principal_id<>a.requested_by OR
      (a.recovery_digest IS NOT NULL AND encode(NEW.native_request_digest,'hex')<>a.recovery_digest) THEN
     RAISE EXCEPTION 'Recovery identity inventory requires its actual command receipt' USING ERRCODE='23514'; END IF;
   PERFORM 1 FROM core.partition p JOIN core.history_family_domain d ON d.singleton
     WHERE p.partition_no=NEW.partition_no AND p.write_state='active' AND p.epoch=NEW.recovery_epoch
       AND p.position=NEW.recovery_position AND d.generation=NEW.domain_generation FOR SHARE OF p,d;
   IF NOT FOUND THEN RAISE EXCEPTION 'Recovery identity inventory home unavailable' USING ERRCODE='23514'; END IF;
   RETURN NEW;
 END IF;
 SELECT xmin::text INTO declared_xmin FROM core.agent_identity_recovery_inventory
   WHERE partition_no=OLD.partition_no AND source_route=OLD.source_route
     AND source_account_id=OLD.source_account_id AND source_direction=OLD.source_direction
     AND source_receipt_id=OLD.source_receipt_id AND state='declared';
 IF declared_xmin IS DISTINCT FROM pg_current_xact_id()::text OR OLD.state<>'declared' OR NEW.state<>'sealed' OR
    NEW.native_writer_state<>'closed' OR
    (to_jsonb(NEW)-ARRAY['expected_locators','expected_event_types','native_writer_state','state']) IS DISTINCT FROM
    (to_jsonb(OLD)-ARRAY['expected_locators','expected_event_types','native_writer_state','state']) OR
    NEW.generation<>1 OR NEW.expected_locators IS NULL OR cardinality(NEW.expected_locators)<>2 OR
    NEW.expected_event_types IS NULL OR
    NEW.expected_event_types IS DISTINCT FROM ARRAY['com.rezics.access.account-updated.v1'] THEN
   RAISE EXCEPTION 'Recovery identity inventory permits only one exact seal' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM core.partition p JOIN core.history_family_domain d ON d.singleton
   WHERE p.partition_no=NEW.partition_no AND p.write_state='active' AND p.epoch=NEW.recovery_epoch
     AND p.position=NEW.recovery_position AND d.generation=NEW.domain_generation FOR SHARE OF p,d;
 IF NOT FOUND THEN RAISE EXCEPTION 'Recovery identity serializer fence changed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION core.agent_identity_touch_receiving(p_partition integer, p_type text, p_locator bytea) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE r record; n integer:=0;
BEGIN
 FOR r IN
   SELECT c.source_route,c.source_account_id,c.source_direction,c.source_receipt_id
   FROM core.agent_identity_history_copy c
   JOIN core.agent_identity_inventory i ON i.partition_no=c.partition_no
     AND i.source_route=c.source_route AND i.source_account_id=c.source_account_id
     AND i.source_direction=c.source_direction AND i.source_receipt_id=c.source_receipt_id
     AND i.state='sealed' AND i.native_writer_state='closed'
     AND i.source_digest=c.source_digest AND i.source_epoch=c.source_epoch
     AND i.source_position=c.source_position AND i.source_transaction_id=c.source_transaction_id
     AND c.receiver_epoch=i.receiver_epoch AND c.domain_generation=i.domain_generation
     AND c.locator=ANY(i.expected_locators)
   WHERE c.partition_no=p_partition AND c.artifact_type=p_type AND c.locator=p_locator
   ORDER BY c.source_route,c.source_account_id,c.source_direction,c.source_receipt_id LIMIT 2
 LOOP
   n:=n+1;
   IF n>1 THEN RAISE EXCEPTION 'Unconverted original identity association fanout' USING ERRCODE='23514'; END IF;
   UPDATE core.agent_identity_sdk_obligation SET generation=generation+1 WHERE partition_no=p_partition
     AND source_route=r.source_route AND source_account_id=r.source_account_id
     AND source_direction=r.source_direction AND source_receipt_id=r.source_receipt_id;
 END LOOP;
END $$;

CREATE FUNCTION core.capture_subject_retention_page_v1(member_birth bigint, lo integer, hi integer) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
DECLARE saved core.subject_retention_page_v1; cuts jsonb;
BEGIN
  IF lo IS NULL OR hi IS NULL OR lo<0 OR hi>4096 OR hi-lo NOT BETWEEN 1 AND 32 THEN
    RAISE EXCEPTION 'Invalid retention page'; END IF;
  PERFORM FROM core.subject_retention_domain WHERE singleton FOR SHARE;
  PERFORM FROM core.subject_subscription_v1 s JOIN core.subject_retention_domain d
    ON d.singleton AND (s.registration_generation,s.restore_generation)=(d.registration_generation,d.restore_generation)
    JOIN search.generation_publication j ON (j.partition_no,j.job,j.physical_target,j.native_incarnation,
      j.consumer,j.generation)=(0,s.job,s.physical_target,s.incarnation,s.consumer,s.generation)
    JOIN search.public_filter_target target ON (target.partition_no,target.physical_target,target.incarnation)=
      (0,s.physical_target,s.incarnation)
    JOIN semantic.public_filter_source src ON (src.partition_no,src.source_id,src.configuration)=
      (0,s.source_id,s.configuration)
    WHERE s.birth=member_birth AND s.opened_xid<>pg_current_xact_id() AND NOT d.fenced
      AND j.binding=jsonb_build_object('source',jsonb_build_object('id',src.source_id,'configuration',src.configuration,
        'epoch',src.owner_epoch,'partition',0),'readDefinition',s.definition,'meaning',jsonb_build_object('digest',s.meaning))
    FOR UPDATE OF s FOR SHARE OF j,target,src;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing committed retention membership'; END IF;
  SELECT * INTO saved FROM core.subject_retention_page_v1 WHERE (birth,first_home)=(member_birth,lo);
  IF FOUND AND saved.end_home<>hi THEN RAISE EXCEPTION 'Original page interval mismatch'; END IF;
  IF saved.birth IS NULL AND coalesce((SELECT end_home FROM core.subject_retention_page_v1
    WHERE birth=member_birth ORDER BY first_home DESC LIMIT 1),0)<>lo THEN RAISE EXCEPTION 'Retention page gap'; END IF;
  SELECT jsonb_agg(jsonb_build_object('home',h.home,'epoch',h.epoch,'generation',h.generation,
      'command',h.command_base::text,'privacy',h.privacy_base::text) ORDER BY h.home) INTO cuts
    FROM generate_series(lo,hi-1) i CROSS JOIN LATERAL core.subject_retention_heads_v1(i) h
    LEFT JOIN core.subject_cleanup_v1 c ON c.home=i
    WHERE (c.home IS NULL OR ((c.owner_epoch,c.home_generation,c.restore_generation)=(h.epoch,h.generation,h.restore)
      AND h.command_base>=c.command_through AND h.privacy_base>=c.privacy_through))
      AND (saved.birth IS NULL OR ((saved.cuts->(i-lo)->>'epoch')::integer=h.epoch
        AND (saved.cuts->(i-lo)->>'generation')::uuid=h.generation
        AND (saved.cuts->(i-lo)->>'command')::bigint>=coalesce(c.command_through,0)
        AND (saved.cuts->(i-lo)->>'privacy')::bigint>=coalesce(c.privacy_through,0)
        AND (saved.cuts->(i-lo)->>'command')::bigint<=h.command_base
        AND (saved.cuts->(i-lo)->>'privacy')::bigint<=h.privacy_base));
  IF jsonb_array_length(cuts) IS DISTINCT FROM hi-lo THEN RAISE EXCEPTION 'Retention home lineage or position changed'; END IF;
  IF saved.birth IS NOT NULL THEN RETURN saved.cuts; END IF;
  INSERT INTO core.subject_retention_page_v1 VALUES(member_birth,lo,hi,cuts);
  RETURN cuts;
END $$;

CREATE FUNCTION core.enable_subject_retention_v1() RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE generation uuid; restore uuid;
BEGIN
  LOCK TABLE core.partition IN SHARE MODE;
  PERFORM FROM core.subject_retention_domain WHERE singleton FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing retention owner'; END IF;
  SELECT a.generation,r.restore_generation INTO STRICT generation,restore
    FROM core.partition p JOIN core.publication_authority_epoch a ON a.home_no=p.partition_no
    CROSS JOIN dbos.workflow_writer_fence_domain r
    WHERE p.partition_no=0 AND r.singleton AND p.write_state='active'
      AND (SELECT count(*) FROM core.partition h WHERE h.partition_no BETWEEN 0 AND 4095
        AND h.write_state='active' AND h.node=p.node)=4096;
  UPDATE core.subject_retention_domain SET registration_generation=generation,restore_generation=restore,
    store_identity=core.subject_retention_store_v1()
    WHERE singleton AND registration_generation IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Retention owner already installed'; END IF;
END $$;

CREATE FUNCTION core.fence_subject_retention_placement() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE core.subject_retention_domain SET fenced=true
    WHERE singleton AND registration_generation IS NOT NULL AND NOT fenced;
  RETURN NEW;
END $$;

CREATE FUNCTION core.guard_subject_retention_v1() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE owner_epoch integer;
BEGIN
  IF TG_OP='TRUNCATE' THEN
    PERFORM FROM core.subject_retention_domain WHERE singleton AND restore_generation IS NULL FOR SHARE;
    IF FOUND THEN RETURN NULL; END IF;
  ELSE
    IF TG_ARGV[0]='privacy' THEN owner_epoch:=OLD.owner_epoch; ELSE owner_epoch:=OLD.epoch; END IF;
    IF core.subject_cleanup_allowed_v1(OLD.partition_no,owner_epoch,OLD.position,TG_ARGV[0]) THEN
      IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
    END IF;
  END IF;
  RAISE EXCEPTION 'Original Subject subscription evidence retained' USING ERRCODE='23514';
END $$;

CREATE FUNCTION core.open_subject_subscription_v1(wanted_job uuid, wanted_bootstrap uuid) RETURNS bigint
    LANGUAGE plpgsql
    AS $$
DECLARE d core.subject_retention_domain; prior core.subject_subscription_v1; member record; next_birth bigint;
BEGIN
  SELECT * INTO STRICT d FROM core.subject_retention_domain WHERE singleton FOR UPDATE;
  SELECT j.job,j.physical_target,j.native_incarnation,j.generation,j.consumer,s.source_id,s.configuration,
    def.read_definition,def.release_digest,def.coverage_keys,
    (j.phase='subject' AND j.home=0 AND j.pass=1 AND j.after_id IS NULL AND j.bootstrap IS NULL
      AND j.observation IS NULL AND j.fence IS NULL) AS fresh
    INTO STRICT member
    FROM search.generation_publication j
    JOIN search.public_filter_target target ON (target.partition_no,target.physical_target,target.incarnation)=
      (0,j.physical_target,j.native_incarnation)
    JOIN semantic.public_filter_read_definition def ON (def.partition_no,def.read_definition)=
      (0,(j.binding->>'readDefinition')::uuid)
    JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=
      (0,def.source_id,def.configuration)
    JOIN core.partition p ON p.partition_no=0 AND p.write_state='active' AND p.epoch=s.owner_epoch
    JOIN core.publication_authority_epoch a ON a.home_no=0 AND a.generation=d.registration_generation
    JOIN dbos.workflow_writer_fence_domain r ON r.singleton AND r.restore_generation=d.restore_generation
    WHERE (j.partition_no,j.job)=(0,wanted_job) AND j.family='subjects' AND j.source_home=0
      AND j.binding=jsonb_build_object('source',jsonb_build_object('id',s.source_id,'configuration',s.configuration,
        'epoch',s.owner_epoch,'partition',0),'readDefinition',def.read_definition,'meaning',jsonb_build_object('digest',def.release_digest))
      AND (j.consumer->>'readDefinition',j.consumer->>'meaningDigest',j.consumer->>'physicalTarget',j.consumer->>'incarnation')=
        (def.read_definition::text,def.release_digest,j.physical_target,j.native_incarnation)
      AND NOT d.fenced AND d.store_identity=core.subject_retention_store_v1()
      AND cardinality(def.coverage_keys) BETWEEN 1 AND 64
      AND octet_length(def.coverage_keys::text)<=16384
      AND def.coverage_keys=ARRAY(SELECT DISTINCT k COLLATE "C" FROM unnest(def.coverage_keys) k ORDER BY 1)
      AND '["scope","catalogue-text"]'=ANY(def.coverage_keys)
    FOR SHARE OF j,target,s,def,r;
  SELECT * INTO prior FROM core.subject_subscription_v1 WHERE job=wanted_job;
  IF FOUND THEN
    IF prior.key_count<>cardinality(member.coverage_keys) OR (prior.bootstrap,prior.definition,prior.meaning,prior.source_id,prior.configuration,prior.consumer,
        prior.generation,prior.physical_target,prior.incarnation,prior.restore_generation,prior.registration_generation)
      IS DISTINCT FROM (wanted_bootstrap,member.read_definition,member.release_digest,member.source_id,
        member.configuration,member.consumer,member.generation,member.physical_target,member.native_incarnation,
        d.restore_generation,d.registration_generation)
      OR EXISTS (SELECT FROM unnest(member.coverage_keys) k WHERE NOT EXISTS (
        SELECT FROM core.subject_subscription_key_v1 WHERE (input_key,birth)=(k,prior.birth)))
      THEN RAISE EXCEPTION 'Original retention membership mismatch'; END IF;
    RETURN prior.birth;
  END IF;
  IF NOT member.fresh OR EXISTS (SELECT FROM semantic.public_filter_bootstrap WHERE (partition_no,bootstrap)=(0,wanted_bootstrap))
    THEN RAISE EXCEPTION 'Bootstrap predates retention'; END IF;
  UPDATE core.subject_retention_domain SET revision=revision+1 WHERE singleton RETURNING revision INTO next_birth;
  INSERT INTO core.subject_subscription_v1 VALUES(next_birth,wanted_job,wanted_bootstrap,member.source_id,
    member.configuration,member.read_definition,cardinality(member.coverage_keys),member.release_digest,member.consumer,member.generation,
    member.physical_target,member.native_incarnation,d.registration_generation,d.restore_generation);
  INSERT INTO core.subject_subscription_key_v1 SELECT k,next_birth FROM unnest(member.coverage_keys) k;
  RETURN next_birth;
END $$;

CREATE FUNCTION core.retain_subject_original_v1() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN RAISE EXCEPTION 'Subject subscription requires original retirement evidence' USING ERRCODE='23514'; END $$;

CREATE FUNCTION core.subject_cleanup_allowed_v1(wanted_home integer, wanted_epoch integer, pos bigint, stream text) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE d core.subject_retention_domain;
BEGIN
  SELECT * INTO STRICT d FROM core.subject_retention_domain WHERE singleton FOR SHARE;
  -- Explicit legacy installation, before the retention owner is enabled.
  IF d.restore_generation IS NULL THEN RETURN true; END IF;
  PERFORM FROM dbos.workflow_writer_fence_domain r
    JOIN semantic.public_filter_privacy_head n ON n.partition_no=wanted_home AND n.owner_epoch=wanted_epoch
      AND NOT n.population_fenced
    WHERE r.singleton AND r.restore_generation=d.restore_generation FOR SHARE OF r,n;
  IF NOT FOUND THEN RETURN false; END IF;
  RETURN EXISTS (SELECT FROM core.subject_cleanup_v1 c
    JOIN core.subject_retention_heads_v1(wanted_home) h ON (c.home,c.owner_epoch,c.home_generation,c.restore_generation)=
      (h.home,h.epoch,h.generation,h.restore)
    WHERE c.home=wanted_home AND c.owner_epoch=wanted_epoch AND c.command_through<=h.command_base
      AND c.privacy_through<=h.privacy_base AND pos>0 AND CASE stream
        WHEN 'command' THEN pos<=c.command_through AND NOT EXISTS (
          SELECT FROM core.consumer_checkpoint pin WHERE pin.partition_no=c.home
            AND pin.position<pos)
        WHEN 'privacy' THEN pos<=c.privacy_through AND NOT EXISTS (
          SELECT FROM semantic.public_filter_home_enrollment e WHERE e.partition_no=c.home AND e.source_position<pos)
        ELSE false END);
END $$;

CREATE FUNCTION core.subject_membership_revision_v1() RETURNS bigint
    LANGUAGE sql
    AS $$
  SELECT d.revision FROM core.subject_retention_domain d
  JOIN core.publication_authority_epoch a ON a.home_no=0 AND a.generation=d.registration_generation
  JOIN dbos.workflow_writer_fence_domain r ON r.singleton AND r.restore_generation=d.restore_generation
  WHERE d.singleton AND NOT d.fenced AND d.store_identity=core.subject_retention_store_v1()
  FOR SHARE OF d,r
$$;

CREATE FUNCTION core.subject_retention_heads_v1(wanted_home integer) RETURNS TABLE(home integer, epoch integer, generation uuid, restore uuid, command_base bigint, privacy_base bigint)
    LANGUAGE sql STABLE
    AS $$
  SELECT h.partition_no,h.epoch,a.generation,r.restore_generation,h.position,n.position
  FROM core.subject_retention_domain d
  JOIN core.publication_authority_epoch reg ON reg.home_no=0 AND reg.generation=d.registration_generation
  JOIN dbos.workflow_writer_fence_domain r ON r.singleton AND r.restore_generation=d.restore_generation
  JOIN core.partition h ON h.partition_no=wanted_home AND h.write_state='active'
  JOIN core.publication_authority_epoch a ON a.home_no=h.partition_no
  JOIN semantic.public_filter_privacy_head n ON n.partition_no=h.partition_no AND n.owner_epoch=h.epoch
    AND NOT n.population_fenced
  WHERE d.singleton AND NOT d.fenced AND d.store_identity=core.subject_retention_store_v1()
$$;

CREATE FUNCTION core.subject_retention_store_v1() RETURNS text
    LANGUAGE sql STABLE
    AS $$
  SELECT c.system_identifier::text||'/'||d.oid::text||'/'||left(pg_walfile_name(pg_current_wal_insert_lsn()),8)
  FROM pg_control_system() c JOIN pg_database d ON d.datname=current_database()
$$;

CREATE FUNCTION core.validate_agent_identity_recovery_inventory() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE i core.agent_identity_recovery_inventory; a access.agent_identity_recovery; r core.receipt;
 expected_receipt bytea; expected_event bytea; c core.agent_identity_history_copy; n integer:=0;
 actual_accounts jsonb; role_count integer;
BEGIN
 SELECT * INTO STRICT i FROM core.agent_identity_recovery_inventory WHERE partition_no=NEW.partition_no
   AND source_route=NEW.source_route AND source_account_id=NEW.source_account_id
   AND source_direction=NEW.source_direction AND source_receipt_id=NEW.source_receipt_id;
 SELECT * INTO STRICT a FROM access.agent_identity_recovery WHERE route=i.source_route
   AND account_id=i.source_account_id AND direction=i.source_direction AND receipt_id=i.source_receipt_id;
 IF i.state<>'sealed' OR i.native_writer_state<>'closed' OR i.producer_version<>1 OR
    i.conversion_coverage<>'native-receipt-outbox/v1' OR cardinality(i.expected_locators)<>2 OR
    i.expected_event_types IS DISTINCT FROM ARRAY['com.rezics.access.account-updated.v1'] OR
    (a.source_partition,a.intent_digest,a.recovery_epoch,a.recovery_position,a.recovery_transaction_id)
      IS DISTINCT FROM (i.partition_no,i.source_digest,i.recovery_epoch,i.recovery_position,i.recovery_transaction_id) THEN
   RAISE EXCEPTION 'Recovery identity serializer inventory incomplete' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM core.partition p JOIN core.history_family_domain d ON d.singleton
   WHERE p.partition_no=i.partition_no AND p.write_state='active' AND p.epoch=i.recovery_epoch
     AND p.epoch=i.receiver_epoch AND p.position=i.recovery_position AND d.generation=i.domain_generation FOR SHARE OF p,d;
 IF NOT FOUND THEN RAISE EXCEPTION 'Recovery identity native fence changed' USING ERRCODE='23514'; END IF;
 SELECT * INTO STRICT r FROM core.receipt WHERE partition_no=i.partition_no AND principal_kind=i.native_principal_kind
   AND principal_id=i.native_principal_id AND command_kind=i.native_command_kind
   AND idempotency_key=i.native_receipt_key AND transaction_id=i.recovery_transaction_id
   AND epoch=i.recovery_epoch AND position=i.recovery_position AND request_digest=i.native_request_digest
   AND payload_state='present' AND response='null'::jsonb AND xmin::text=pg_current_xact_id()::text;
 expected_receipt:=decode('0101','hex')||substring(int4send(i.partition_no) from 3 for 2)||decode('01','hex')||
   uuid_send(i.native_principal_id)||int4send(7)||
   substring(int4send(split_part(i.native_receipt_key,'.',2)::integer) from 3 for 2)||
   decode(translate(split_part(i.native_receipt_key,'.',3),'-_','+/')||'=','base64');
 expected_event:=decode('0102','hex')||substring(int4send(i.partition_no) from 3 for 2)||
   int8send(i.recovery_position)||decode('0000','hex');
 IF i.expected_locators[1] IS DISTINCT FROM expected_receipt OR i.expected_locators[2] IS DISTINCT FROM expected_event THEN
   RAISE EXCEPTION 'Recovery identity serializer locator cut changed' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM core.outbox WHERE partition_no=i.partition_no AND epoch=i.recovery_epoch
   AND position=i.recovery_position AND event_seq=0 AND event_count=1
   AND type='com.rezics.access.account-updated.v1' AND subject=i.source_account_id::text
   AND data=jsonb_build_object('accountId',i.source_account_id::text) AND payload_state='present'
   AND xmin::text=pg_current_xact_id()::text;
 IF NOT FOUND THEN RAISE EXCEPTION 'Recovery identity event is not its actual account wakeup' USING ERRCODE='23514'; END IF;
 FOR c IN SELECT * FROM core.agent_identity_history_copy WHERE partition_no=i.partition_no
   AND source_route=i.source_route AND source_account_id=i.source_account_id AND source_direction=i.source_direction
   AND source_receipt_id=i.source_receipt_id AND source_digest=i.source_digest AND source_epoch=i.recovery_epoch
   AND source_position=i.recovery_position AND source_transaction_id=i.recovery_transaction_id
   ORDER BY artifact_type,locator LIMIT 3 FOR SHARE
 LOOP
   n:=n+1;
   IF n>2 OR c.receiver_epoch<>i.receiver_epoch OR c.domain_generation<>i.domain_generation OR
      NOT c.locator=ANY(i.expected_locators) THEN
     RAISE EXCEPTION 'Recovery identity physical copy cut changed' USING ERRCODE='23514'; END IF;
   SELECT jsonb_agg(jsonb_build_array(account_route,account_id::text,roles) ORDER BY account_route,account_id),count(*)
     INTO actual_accounts,role_count FROM (
       SELECT account_route,account_id,roles,minimizer_version FROM core.history_locator
       WHERE partition_no=i.partition_no AND artifact_type=c.artifact_type AND locator=c.locator
       ORDER BY account_route,account_id LIMIT 65 FOR SHARE
     ) scope;
   IF role_count NOT BETWEEN 1 AND 64 OR actual_accounts IS DISTINCT FROM i.expected_accounts OR
      EXISTS (SELECT 1 FROM core.history_locator WHERE partition_no=i.partition_no
        AND artifact_type=c.artifact_type AND locator=c.locator AND minimizer_version<>1) THEN
     RAISE EXCEPTION 'Recovery identity all-role scope changed' USING ERRCODE='23514'; END IF;
 END LOOP;
 IF n<>2 THEN RAISE EXCEPTION 'Recovery identity requires exactly two actual serializers' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

CREATE TABLE core.agent_identity_recovery_inventory (
    partition_no integer NOT NULL,
    source_route integer NOT NULL,
    source_account_id uuid NOT NULL,
    source_direction text NOT NULL,
    source_receipt_id uuid NOT NULL,
    source_digest text NOT NULL,
    recovery_epoch integer NOT NULL,
    recovery_position bigint NOT NULL,
    recovery_transaction_id uuid CONSTRAINT agent_identity_recovery_invent_recovery_transaction_id_not_null NOT NULL,
    receiver_epoch integer NOT NULL,
    domain_generation bigint NOT NULL,
    generation bigint DEFAULT 1 NOT NULL,
    producer_version integer DEFAULT 1 NOT NULL,
    conversion_coverage text DEFAULT 'native-receipt-outbox/v1'::text NOT NULL,
    native_writer_state text DEFAULT 'open'::text NOT NULL,
    native_command_kind text NOT NULL,
    native_principal_kind text CONSTRAINT agent_identity_recovery_inventor_native_principal_kind_not_null NOT NULL,
    native_principal_id uuid NOT NULL,
    native_receipt_key text NOT NULL,
    native_request_digest bytea CONSTRAINT agent_identity_recovery_inventor_native_request_digest_not_null NOT NULL,
    expected_accounts jsonb NOT NULL,
    expected_locators bytea[],
    expected_event_types text[],
    state text DEFAULT 'declared'::text NOT NULL,
    CONSTRAINT agent_identity_recovery_inventory_accounts_check CHECK (((jsonb_typeof(expected_accounts) = 'array'::text) AND (jsonb_array_length(expected_accounts) BETWEEN 1 AND 64))),
    CONSTRAINT agent_identity_recovery_inventory_command_check CHECK (((native_command_kind = 'access.agent-identity.recover'::text) AND (native_principal_kind = 'account'::text))),
    CONSTRAINT agent_identity_recovery_inventory_cut_check CHECK ((((state = 'declared'::text) AND (expected_locators IS NULL) AND (expected_event_types IS NULL) AND (native_writer_state = 'open'::text)) OR ((state = 'sealed'::text) AND (expected_locators IS NOT NULL) AND (cardinality(expected_locators) = 2) AND (expected_event_types IS NOT NULL) AND (expected_event_types = ARRAY['com.rezics.access.account-updated.v1'::text]) AND (native_writer_state = 'closed'::text)))),
    CONSTRAINT agent_identity_recovery_inventory_digest_check CHECK ((source_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT agent_identity_recovery_inventory_domain_check CHECK (((domain_generation > 0) AND (generation = 1))),
    CONSTRAINT agent_identity_recovery_inventory_epoch_check CHECK (((recovery_epoch > 0) AND (receiver_epoch > 0) AND (recovery_epoch = receiver_epoch))),
    CONSTRAINT agent_identity_recovery_inventory_key_check CHECK ((source_direction = ANY (ARRAY['account-agent.verify'::text, 'account-agent.unverify'::text]))),
    CONSTRAINT agent_identity_recovery_inventory_partition_check CHECK ((partition_no = (source_route / 16))),
    CONSTRAINT agent_identity_recovery_inventory_position_check CHECK ((recovery_position > 0)),
    CONSTRAINT agent_identity_recovery_inventory_producer_check CHECK (((producer_version = 1) AND (conversion_coverage = 'native-receipt-outbox/v1'::text))),
    CONSTRAINT agent_identity_recovery_inventory_request_check CHECK ((octet_length(native_request_digest) = 32)),
    CONSTRAINT agent_identity_recovery_inventory_route_check CHECK ((source_route = ((get_byte(uuid_send(source_account_id), 10) * 256) + get_byte(uuid_send(source_account_id), 11)))),
    CONSTRAINT agent_identity_recovery_inventory_state_check CHECK ((state = ANY (ARRAY['declared'::text, 'sealed'::text]))),
    CONSTRAINT agent_identity_recovery_inventory_writer_check CHECK ((native_writer_state = ANY (ARRAY['open'::text, 'closed'::text]))),
    CONSTRAINT agent_identity_recovery_inventory_pkey PRIMARY KEY (partition_no, source_route, source_account_id, source_direction, source_receipt_id)
);

CREATE TABLE core.subject_retention_domain (
    singleton boolean NOT NULL,
    revision bigint DEFAULT 0 NOT NULL,
    fenced boolean DEFAULT false NOT NULL,
    registration_generation uuid,
    restore_generation uuid,
    store_identity text,
    CONSTRAINT subject_retention_domain_check CHECK (((store_identity IS NULL) = (restore_generation IS NULL))),
    CONSTRAINT subject_retention_domain_check1 CHECK (((registration_generation IS NULL) = (restore_generation IS NULL))),
    CONSTRAINT subject_retention_domain_check2 CHECK (((revision = 0) OR (restore_generation IS NOT NULL))),
    CONSTRAINT subject_retention_domain_revision_check CHECK ((revision >= 0)),
    CONSTRAINT subject_retention_domain_singleton_check CHECK (singleton),
    CONSTRAINT subject_retention_domain_pkey PRIMARY KEY (singleton)
);

CREATE TABLE core.subject_retention_page_v1 (
    birth bigint NOT NULL,
    first_home integer NOT NULL,
    end_home integer NOT NULL,
    cuts jsonb NOT NULL,
    CONSTRAINT subject_retention_page_v1_check CHECK (((end_home <= 4096) AND (((end_home - first_home) >= 1) AND ((end_home - first_home) <= 32)))),
    CONSTRAINT subject_retention_page_v1_check1 CHECK (((jsonb_typeof(cuts) = 'array'::text) AND (jsonb_array_length(cuts) = (end_home - first_home)))),
    CONSTRAINT subject_retention_page_v1_first_home_check CHECK ((first_home BETWEEN 0 AND 4095)),
    CONSTRAINT subject_retention_page_v1_pkey PRIMARY KEY (birth, first_home)
);

CREATE TABLE core.subject_subscription_key_v1 (
    input_key text NOT NULL COLLATE pg_catalog."C",
    birth bigint NOT NULL,
    CONSTRAINT subject_subscription_key_v1_input_key_check CHECK ((octet_length(input_key) BETWEEN 1 AND 2048)),
    CONSTRAINT subject_subscription_key_v1_pkey PRIMARY KEY (input_key, birth)
);

CREATE TABLE core.subject_subscription_v1 (
    birth bigint NOT NULL,
    job uuid NOT NULL,
    bootstrap uuid NOT NULL,
    source_id uuid NOT NULL,
    configuration uuid NOT NULL,
    definition uuid NOT NULL,
    key_count integer NOT NULL,
    meaning text NOT NULL,
    consumer jsonb NOT NULL,
    generation bigint NOT NULL,
    physical_target text NOT NULL,
    incarnation text NOT NULL,
    registration_generation uuid NOT NULL,
    restore_generation uuid NOT NULL,
    opened_xid xid8 DEFAULT pg_current_xact_id() NOT NULL,
    CONSTRAINT subject_subscription_v1_birth_check CHECK ((birth > 0)),
    CONSTRAINT subject_subscription_v1_consumer_check CHECK ((octet_length((consumer)::text) <= 8192)),
    CONSTRAINT subject_subscription_v1_generation_check CHECK ((generation > 0)),
    CONSTRAINT subject_subscription_v1_incarnation_check CHECK ((octet_length(incarnation) BETWEEN 1 AND 255)),
    CONSTRAINT subject_subscription_v1_key_count_check CHECK ((key_count BETWEEN 1 AND 64)),
    CONSTRAINT subject_subscription_v1_meaning_check CHECK ((octet_length(meaning) BETWEEN 1 AND 128)),
    CONSTRAINT subject_subscription_v1_physical_target_check CHECK ((octet_length(physical_target) BETWEEN 1 AND 255)),
    CONSTRAINT subject_subscription_v1_bootstrap_key UNIQUE (bootstrap),
    CONSTRAINT subject_subscription_v1_job_key UNIQUE (job),
    CONSTRAINT subject_subscription_v1_pkey PRIMARY KEY (birth)
);

-- Indexes
CREATE UNIQUE INDEX agent_identity_reversal_terminal_receipt ON core.receipt (partition_no, transaction_id) WHERE (command_kind = 'access.agent-verification.reversed'::text);

CREATE UNIQUE INDEX commerce_live_copy_receipt_position ON core.receipt (partition_no, "position") WHERE ((principal_kind = 'account'::text) AND (command_kind = ANY (ARRAY['commerce.checkout.record'::text, 'commerce.checkout.refresh'::text, 'commerce.checkout.apply'::text])));

CREATE UNIQUE INDEX commerce_live_copy_receipt_transaction ON core.receipt (partition_no, transaction_id) WHERE ((principal_kind = 'account'::text) AND (command_kind = ANY (ARRAY['commerce.checkout.record'::text, 'commerce.checkout.refresh'::text, 'commerce.checkout.apply'::text])));

CREATE INDEX conversation_activity_publication_source_idx ON core.outbox (partition_no, subject, "position", event_seq) WHERE ((type = 'com.rezics.content.post.published.v1'::text) AND (payload_state = 'present'::text));

CREATE INDEX history_event_consumer_open_consumer ON core.history_event_consumer (consumer) WHERE (state = 'open'::text);

CREATE INDEX semantic_link_input_pending_idx ON core.outbox (partition_no, epoch, "position") WHERE ((type = 'com.rezics.semantic.links.changed.v1'::text) AND (payload_state = 'present'::text));

CREATE INDEX subject_access_original_keys ON core.subject_subscription_key_v1 (birth, input_key);

CREATE INDEX subject_nonzero_command_home ON core.partition (partition_no) WHERE ("position" > 0);

CREATE INDEX subject_retention_creation_pin ON core.consumer_checkpoint (partition_no, "position");

-- Initial state
INSERT INTO core.subject_retention_domain (singleton) VALUES (true);

-- Triggers
CREATE TRIGGER agent_identity_inventory_copy_guard BEFORE INSERT ON core.agent_identity_history_copy
    FOR EACH ROW EXECUTE FUNCTION core.agent_identity_inventory_copy_guard();

CREATE TRIGGER agent_identity_recovery_copy_guard BEFORE INSERT ON core.agent_identity_history_copy
    FOR EACH ROW EXECUTE FUNCTION core.agent_identity_recovery_copy_guard();

ALTER TABLE core.agent_identity_history_copy ENABLE ALWAYS TRIGGER agent_identity_recovery_copy_guard;

CREATE TRIGGER agent_identity_recovery_inventory_guard BEFORE INSERT OR DELETE OR UPDATE ON core.agent_identity_recovery_inventory
    FOR EACH ROW EXECUTE FUNCTION core.agent_identity_recovery_inventory_guard();

ALTER TABLE core.agent_identity_recovery_inventory ENABLE ALWAYS TRIGGER agent_identity_recovery_inventory_guard;

CREATE CONSTRAINT TRIGGER agent_identity_recovery_inventory_native_commit AFTER INSERT OR UPDATE ON core.agent_identity_recovery_inventory DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION core.validate_agent_identity_recovery_inventory();

CREATE TRIGGER partition_coverage_change AFTER INSERT OR DELETE OR UPDATE OF partition_no, node, write_state, moved_to, epoch ON core.partition
    FOR EACH ROW EXECUTE FUNCTION core.capture_partition_coverage();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER partition_coverage_change;

CREATE TRIGGER partition_coverage_truncate AFTER TRUNCATE ON core.partition
    FOR EACH STATEMENT EXECUTE FUNCTION core.clear_partition_coverage();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER partition_coverage_truncate;

CREATE TRIGGER subject_retention_immutable BEFORE DELETE OR UPDATE ON core.subject_retention_page_v1
    FOR EACH ROW EXECUTE FUNCTION core.retain_subject_original_v1();

CREATE TRIGGER subject_retention_immutable BEFORE DELETE OR UPDATE ON core.subject_subscription_key_v1
    FOR EACH ROW EXECUTE FUNCTION core.retain_subject_original_v1();

CREATE TRIGGER subject_retention_immutable BEFORE DELETE OR UPDATE ON core.subject_subscription_v1
    FOR EACH ROW EXECUTE FUNCTION core.retain_subject_original_v1();

CREATE TRIGGER subject_retention_outbox BEFORE DELETE OR UPDATE OF partition_no, "position", epoch, event_seq, event_count, id, type, subject, data, payload_state ON core.outbox
    FOR EACH ROW EXECUTE FUNCTION core.guard_subject_retention_v1('command');

ALTER TABLE core.outbox ENABLE ALWAYS TRIGGER subject_retention_outbox;

CREATE TRIGGER subject_retention_placement AFTER UPDATE OF node,write_state,epoch,moved_to ON core.partition
  FOR EACH ROW WHEN ((OLD.node,OLD.write_state,OLD.epoch,OLD.moved_to) IS DISTINCT FROM
    (NEW.node,NEW.write_state,NEW.epoch,NEW.moved_to))
  EXECUTE FUNCTION core.fence_subject_retention_placement();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER subject_retention_placement;

CREATE TRIGGER subject_retention_truncate BEFORE TRUNCATE ON core.outbox
    FOR EACH STATEMENT EXECUTE FUNCTION core.guard_subject_retention_v1();

ALTER TABLE core.outbox ENABLE ALWAYS TRIGGER subject_retention_truncate;

CREATE TRIGGER subject_retention_truncate BEFORE TRUNCATE ON core.subject_cleanup_v1
    FOR EACH STATEMENT EXECUTE FUNCTION core.retain_subject_original_v1();

CREATE TRIGGER subject_retention_truncate BEFORE TRUNCATE ON core.subject_retention_domain
    FOR EACH STATEMENT EXECUTE FUNCTION core.retain_subject_original_v1();

CREATE TRIGGER subject_retention_truncate BEFORE TRUNCATE ON core.subject_retention_page_v1
    FOR EACH STATEMENT EXECUTE FUNCTION core.retain_subject_original_v1();

CREATE TRIGGER subject_retention_truncate BEFORE TRUNCATE ON core.subject_subscription_key_v1
    FOR EACH STATEMENT EXECUTE FUNCTION core.retain_subject_original_v1();

CREATE TRIGGER subject_retention_truncate BEFORE TRUNCATE ON core.subject_subscription_v1
    FOR EACH STATEMENT EXECUTE FUNCTION core.retain_subject_original_v1();

CREATE TRIGGER subject_retention_watermark BEFORE DELETE ON core.subject_cleanup_v1
    FOR EACH ROW EXECUTE FUNCTION core.retain_subject_original_v1();

CREATE TRIGGER subject_retention_watermark BEFORE DELETE ON core.subject_retention_domain
    FOR EACH ROW EXECUTE FUNCTION core.retain_subject_original_v1();

-- Foreign keys
ALTER TABLE core.subject_retention_page_v1
    ADD CONSTRAINT subject_retention_page_v1_birth_fkey
    FOREIGN KEY (birth)
    REFERENCES core.subject_subscription_v1(birth);

ALTER TABLE core.subject_subscription_key_v1
    ADD CONSTRAINT subject_subscription_key_v1_birth_fkey
    FOREIGN KEY (birth)
    REFERENCES core.subject_subscription_v1(birth);

-- Triggers
CREATE TRIGGER subject_retention_basis BEFORE DELETE OR UPDATE OF partition_no, transaction_id, epoch, "position" ON editorial.write_basis
    FOR EACH ROW EXECUTE FUNCTION core.guard_subject_retention_v1('command');

ALTER TABLE editorial.write_basis ENABLE ALWAYS TRIGGER subject_retention_basis;

CREATE TRIGGER subject_retention_truncate BEFORE TRUNCATE ON editorial.write_basis
    FOR EACH STATEMENT EXECUTE FUNCTION core.guard_subject_retention_v1();

ALTER TABLE editorial.write_basis ENABLE ALWAYS TRIGGER subject_retention_truncate;

-- Foreign keys
ALTER TABLE core.agent_identity_recovery_inventory
    ADD CONSTRAINT agent_identity_recovery_inventory_source_fkey
    FOREIGN KEY (source_route, source_account_id, source_direction, source_receipt_id)
    REFERENCES access.agent_identity_recovery(route, account_id, direction, receipt_id);

-- One reference per withdrawal. Neither a deadline nor a clear authorizes source disposal.
CREATE SEQUENCE core.trash_order;
CREATE TABLE core.trash_item (
    listed_at bigint NOT NULL DEFAULT nextval('core.trash_order'),
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    owner_id uuid NOT NULL,
    kind text NOT NULL CHECK (kind ~ '^[a-z][a-z0-9_]{0,63}$'),
    resource_id text NOT NULL CHECK (octet_length(resource_id) BETWEEN 1 AND 512),
    parent_id text CHECK (octet_length(parent_id) BETWEEN 1 AND 512),
    deleted_at timestamptz NOT NULL,
    deletion_id uuid NOT NULL,
    restore_until timestamptz NOT NULL,
    cleared_at timestamptz,
    ticket uuid NOT NULL DEFAULT gen_random_uuid(),
    PRIMARY KEY (route, owner_id, kind, resource_id, deletion_id),
    UNIQUE (ticket)
);
CREATE INDEX trash_owner_page ON core.trash_item(owner_id, restore_until DESC, ticket DESC) WHERE cleared_at IS NULL;
CREATE INDEX trash_retained_page ON core.trash_item(owner_id, (COALESCE(cleared_at, restore_until)) DESC, ticket DESC);
CREATE INDEX trash_source ON core.trash_item(route, owner_id, kind, resource_id, deleted_at DESC, deletion_id DESC);
CREATE INDEX trash_owner_cleanup ON core.trash_item(route, owner_id, ticket);

CREATE TABLE core.trash_recovery (
    route integer NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    ticket uuid NOT NULL,
    kind text NOT NULL,
    resource_id text NOT NULL,
    deletion_id uuid NOT NULL,
    reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 512),
    recorded_at timestamptz NOT NULL,
    PRIMARY KEY (route, id)
);
CREATE INDEX trash_recovery_owner ON core.trash_recovery(route,owner_id,id);
CREATE INDEX trash_recovery_actor ON core.trash_recovery(route,actor_id,id);

CREATE FUNCTION core.register_trash(p_route integer, p_owner uuid, p_kind text, p_resource text, p_parent text,
    p_deleted timestamptz, p_episode uuid) RETURNS uuid LANGUAGE sql AS $$
    INSERT INTO core.trash_item(route, owner_id, kind, resource_id, parent_id, deleted_at, deletion_id, restore_until)
    VALUES (p_route, p_owner, p_kind, p_resource, p_parent, p_deleted, COALESCE(p_episode, gen_random_uuid()),
            p_deleted + interval '720 hours')
    RETURNING deletion_id
$$;

CREATE FUNCTION core.consume_trash(p_route integer, p_owner uuid, p_kind text, p_resource text,
    p_episode uuid, p_at timestamptz) RETURNS boolean LANGUAGE sql AS $$
    WITH selected AS (
        SELECT ticket FROM core.trash_item
        WHERE route=p_route AND owner_id=p_owner AND kind=p_kind AND resource_id=p_resource
          AND (p_episode IS NULL OR deletion_id=p_episode)
        ORDER BY deleted_at DESC, deletion_id DESC LIMIT 1 FOR UPDATE
    ), consumed AS (
        DELETE FROM core.trash_item i USING selected s
        WHERE i.ticket=s.ticket AND i.route=p_route AND i.owner_id=p_owner
          AND i.cleared_at IS NULL AND i.restore_until > p_at
        RETURNING true
    )
    SELECT EXISTS (SELECT FROM consumed)
$$;

CREATE INDEX trash_proposals ON core.trash_item(owner_id,restore_until DESC,(parent_id::uuid) DESC,(resource_id::uuid) DESC)
WHERE kind='contribution' AND cleared_at IS NULL;
CREATE INDEX trash_episode ON core.trash_item(route,kind,resource_id,deletion_id);
CREATE FUNCTION core.trash_until(home integer, family text, source_id uuid, episode uuid)
RETURNS timestamptz LANGUAGE sql STABLE AS $$
    SELECT restore_until FROM core.trash_item
    WHERE route=home AND kind=family AND resource_id=source_id::text AND deletion_id=episode AND cleared_at IS NULL
$$;

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'The initial database baseline cannot be rolled back';
END $$;
