-- migrate:up

-- The SDK owns its namespace, start witness and physical copy observer.
-- Keep these local receipts separate from transferable business rows.
CREATE TABLE core.work_history_installation (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  installation uuid NOT NULL,
  restore_generation uuid NOT NULL,
  source_origin boolean NOT NULL,
  gap text
);

-- The actual key and serialized bytes can contain identifiers. Keep their
-- fingerprints only, never a second copy of the identifier or payload.
CREATE TABLE core.work_history_sdk (
  actual bytea PRIMARY KEY CHECK (octet_length(actual)=32),
  descriptor bytea NOT NULL CHECK (octet_length(descriptor)=32),
  input_digest bytea NOT NULL CHECK (octet_length(input_digest)=32),
  kind text NOT NULL CHECK (kind IN ('scoped','coordinate','job','unbound')),
  work_id uuid,
  source_partition integer,
  source_transaction uuid,
  request_digest bytea,
  scope_digest bytea,
  CHECK ((kind='scoped')=(work_id IS NOT NULL AND source_partition IS NOT NULL
    AND source_transaction IS NOT NULL AND request_digest IS NOT NULL AND scope_digest IS NOT NULL))
);

CREATE UNIQUE INDEX work_history_sdk_work ON core.work_history_sdk(work_id) WHERE work_id IS NOT NULL;

CREATE INDEX work_history_sdk_coordinate ON core.work_history_sdk(actual) WHERE kind='coordinate';

CREATE TABLE core.work_history_original (
  partition_no integer NOT NULL,
  work_id uuid NOT NULL,
  actual bytea NOT NULL,
  source_partition integer NOT NULL,
  source_transaction uuid NOT NULL,
  request_digest bytea NOT NULL,
  scope_digest bytea NOT NULL,
  PRIMARY KEY (partition_no,work_id),
  CHECK (partition_no IN (0,source_partition))
);

-- A sparse queue for unreceived work. A disappearing source intent cannot
-- certify receipt, nor can unrelated work hold up another account's cut.
CREATE TABLE core.work_history_unreceived (
  partition_no integer NOT NULL,
  account_key bytea NOT NULL,
  work_id uuid NOT NULL,
  PRIMARY KEY (partition_no,account_key,work_id),
  FOREIGN KEY (partition_no,work_id) REFERENCES core.work_history_original(partition_no,work_id)
);
CREATE INDEX work_history_unreceived_work ON core.work_history_unreceived(partition_no,work_id);

CREATE TABLE core.work_history_coordinate (
  workflow_id text COLLATE "C" CHECK (octet_length(workflow_id)<=256),
  account_key bytea NOT NULL,
  PRIMARY KEY(workflow_id,account_key)
);
CREATE INDEX work_history_coordinate_account ON core.work_history_coordinate(account_key);

-- Cover pre-receiver enqueue (operational work) and destination enqueue.
CREATE INDEX work_history_actual ON core.history_work (
  (request->>'workflowId'),partition_no,work_id
) WHERE request IS NOT NULL AND octet_length(request->>'workflowId')<=1024;

CREATE FUNCTION core.work_history_block(reason text) RETURNS void
  LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE source_failed boolean:=reason LIKE 'sdk-source-%' OR reason LIKE 'sdk-locator-%' OR reason='sdk-custody-conflict';
BEGIN
  IF pg_trigger_depth()=0 THEN RAISE EXCEPTION 'Native work history observer required'; END IF;
  -- A malformed origin can have missing roles. Revoke the source proof
  -- independently even if an earlier root gap was already recorded.
  UPDATE core.work_history_installation SET gap=coalesce(gap,reason),source_origin=source_origin AND NOT source_failed
    WHERE singleton AND (gap IS NULL OR (source_failed AND source_origin));
  IF FOUND THEN
    UPDATE core.history_family_domain SET generation=generation+1 WHERE singleton;
  END IF;
END $$;

CREATE FUNCTION core.work_history_preserve() RETURNS trigger
  LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF TG_OP='TRUNCATE' OR pg_trigger_depth()<2 THEN RAISE EXCEPTION 'Permanent work history evidence'; END IF;
  IF TG_OP='INSERT' AND TG_TABLE_NAME<>'work_history_installation' THEN RETURN NEW; END IF;
  IF TG_OP='DELETE' AND TG_TABLE_NAME IN ('work_history_unreceived','work_history_coordinate') THEN RETURN OLD; END IF;
  IF TG_OP='UPDATE' AND TG_TABLE_NAME='work_history_installation' THEN
    IF NEW.gap IS NOT NULL AND (OLD.gap IS NULL OR OLD.gap=NEW.gap)
       AND OLD.installation=NEW.installation AND OLD.restore_generation=NEW.restore_generation
       AND (OLD.source_origin OR NOT NEW.source_origin) THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'Immutable work history evidence';
END $$;

-- A second locator, a duplicate role, or a changed source fails.
CREATE FUNCTION core.work_history_scope(w core.history_work) RETURNS boolean
  LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE key bytea:=decode('0103','hex')||convert_to(w.work_id::text,'UTF8');
        accounts jsonb:=w.scope->'accounts'; observed jsonb;
BEGIN
  IF w.source_partition IS NULL OR w.source_transaction IS NULL OR w.owner IS NULL
    OR w.partition_no NOT IN (0,w.source_partition) OR w.state='retired'
    OR w.scope->>'artifactType' IS DISTINCT FROM 'durable-work/v1'
    OR jsonb_typeof(accounts) IS DISTINCT FROM 'array' OR jsonb_array_length(accounts) NOT BETWEEN 1 AND 64
    OR NOT (octet_length(w.request->>'workflowId') BETWEEN 1 AND 1024)
    OR w.request->>'workflowId' IS NULL THEN RETURN false; END IF;
  SELECT jsonb_agg(jsonb_build_object('accountRoute',account_route,'accountId',account_id,'roles',roles)
                     ORDER BY account_route,account_id)
    INTO observed FROM (
      SELECT account_route,account_id,roles FROM core.history_locator
       WHERE partition_no=w.partition_no AND artifact_type='durable-work/v1' AND locator=key
       ORDER BY account_route,account_id LIMIT 65 FOR SHARE
    ) refs;
  RETURN observed IS NOT NULL AND jsonb_array_length(accounts)=jsonb_array_length(observed)
    AND accounts @> observed AND observed @> accounts;
END $$;

-- Release only when both homes name the identical original and there was
-- a committed, same-transaction SDK creation. Retirement belongs to History.
CREATE FUNCTION core.work_history_receive(id uuid) RETURNS void
  LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE src integer; part integer;
BEGIN
  IF pg_trigger_depth()=0 THEN RAISE EXCEPTION 'Native work history observer required'; END IF;
  SELECT r.source_partition INTO src
    FROM core.work_history_original r
    LEFT JOIN core.work_history_original s USING(work_id,actual,source_partition,source_transaction,request_digest,scope_digest)
    JOIN core.work_history_sdk a USING(work_id,actual,source_partition,source_transaction,request_digest,scope_digest)
    JOIN core.history_work w ON w.partition_no=0 AND w.work_id=r.work_id AND w.admitted
   WHERE r.partition_no=0 AND r.work_id=id AND a.kind='scoped'
     AND (s.partition_no=r.source_partition OR (w.owner='access.agent-identity' AND EXISTS (
       SELECT FROM core.agent_identity_work x WHERE x.custody_id=id AND x.creation_captured
         AND x.request_digest=r.request_digest AND x.source->>'partition'=r.source_partition::text
         AND x.source->>'transactionId'=r.source_transaction::text)));
  IF NOT FOUND THEN RETURN; END IF;
  FOREACH part IN ARRAY ARRAY[0,src] LOOP
    DELETE FROM core.work_history_unreceived WHERE partition_no=part AND work_id=id;
    IF FOUND THEN
      PERFORM core.history_family_touch_artifact(part,'durable-work/v1',decode('0103','hex')||convert_to(id::text,'UTF8'));
    END IF;
    EXIT WHEN src=0;
  END LOOP;
END $$;

CREATE FUNCTION core.work_history_enroll() RETURNS trigger
  LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE w core.history_work; ref record;
BEGIN
  SELECT * INTO w FROM core.history_work WHERE (partition_no,work_id)=(NEW.partition_no,NEW.work_id) FOR SHARE;
  IF NOT FOUND OR NOT core.work_history_scope(w) OR
     (NEW.request,NEW.scope,NEW.owner,NEW.source_partition,NEW.source_transaction,NEW.request_digest)
       IS DISTINCT FROM (w.request,w.scope,w.owner,w.source_partition,w.source_transaction,w.request_digest) THEN
    PERFORM core.work_history_block('sdk-source-unbound');
    RETURN NULL;
  END IF;
  INSERT INTO core.work_history_original(partition_no,work_id,actual,source_partition,source_transaction,request_digest,scope_digest)
    VALUES(w.partition_no,w.work_id,sha256(convert_to(w.request->>'workflowId','UTF8')),w.source_partition,
       w.source_transaction,w.request_digest,sha256(convert_to(jsonb_build_array(w.owner,w.scope,w.request)::text,'UTF8')));
  FOR ref IN SELECT account_route,account_id FROM core.history_locator
    WHERE partition_no=w.partition_no AND artifact_type='durable-work/v1'
      AND locator=decode('0103','hex')||convert_to(w.work_id::text,'UTF8')
    ORDER BY account_route,account_id LIMIT 64 LOOP
    IF NOT EXISTS (SELECT FROM core.history_seal WHERE partition_no=w.partition_no AND account_route=ref.account_route
        AND account_id=ref.account_id AND phase='open' FOR SHARE) THEN
      PERFORM core.work_history_block('sdk-source-after-seal');
    END IF;
    INSERT INTO core.work_history_unreceived VALUES(w.partition_no,sha256(uuid_send(ref.account_id)),w.work_id);
    PERFORM core.history_family_touch(ref.account_route,ref.account_id);
  END LOOP;
  PERFORM core.work_history_receive(w.work_id);
  RETURN NULL;
EXCEPTION WHEN data_exception THEN
  PERFORM core.work_history_block('sdk-source-invalid');
  RETURN NULL;
END $$;

CREATE FUNCTION core.work_history_watch() RETURNS trigger
  LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF TG_OP<>'UPDATE' THEN
    PERFORM core.work_history_block('sdk-source-removed');
  ELSIF (NEW.partition_no,NEW.work_id,NEW.request_digest,NEW.owner,NEW.source_partition,NEW.source_transaction)
     IS DISTINCT FROM (OLD.partition_no,OLD.work_id,OLD.request_digest,OLD.owner,OLD.source_partition,OLD.source_transaction)
    OR (OLD.admitted AND NOT NEW.admitted)
    OR ((NEW.scope,NEW.request) IS DISTINCT FROM (OLD.scope,OLD.request)
        AND NOT (NEW.state='retired' AND NEW.scope IS NULL AND NEW.request IS NULL)) THEN
    PERFORM core.work_history_block('sdk-source-changed');
  ELSIF NEW.admitted AND NOT OLD.admitted THEN
    PERFORM core.work_history_receive(NEW.work_id);
  END IF;
  RETURN NULL;
END $$;

-- A late/unowned inverse must not escape the same source declaration.
-- Only the progress state and its barrier may change after enrollment.
CREATE FUNCTION core.work_history_locator() RETURNS trigger
  LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE id uuid;
BEGIN
  IF TG_OP='INSERT' THEN
    IF octet_length(NEW.locator)=38 AND substring(NEW.locator,1,2)=decode('0103','hex') THEN
      id:=convert_from(substring(NEW.locator,3),'UTF8')::uuid;
      IF NEW.locator=decode('0103','hex')||convert_to(id::text,'UTF8') AND EXISTS (SELECT FROM core.history_work w
          WHERE w.partition_no=NEW.partition_no AND w.work_id=id
            AND w.scope->'accounts' @> jsonb_build_array(jsonb_build_object(
              'accountRoute',NEW.account_route,'accountId',NEW.account_id,'roles',NEW.roles)))
         THEN RETURN NULL; END IF;
    END IF;
  ELSIF TG_OP='UPDATE' AND (OLD.partition_no,OLD.account_id,OLD.account_route,OLD.artifact_type,OLD.locator,OLD.roles)
    =(NEW.partition_no,NEW.account_id,NEW.account_route,NEW.artifact_type,NEW.locator,NEW.roles) THEN
    RETURN NULL;
  END IF;
  PERFORM core.work_history_block('sdk-locator-unbound');
  RETURN NULL;
EXCEPTION WHEN data_exception THEN
  PERFORM core.work_history_block('sdk-locator-invalid');
  RETURN NULL;
END $$;

-- Closed schedule definitions and step output vocabulary. These declarations
-- alone never cover a copy. The native occurrence and every value are checked.
CREATE FUNCTION core.work_history_schedule_contract()
RETURNS TABLE (workflow text, slot text, cron text, queue text, steps text[])
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  VALUES
    ('kernel.workflowRetention','kernel.workflowRetention.every-10-minutes','*/10 * * * *','maintenance',
      ARRAY['kernel.workflowRetention.start','kernel.workflowRetention.batch']),
    ('content.review-census.sweep','content.review-census.hourly','0 * * * *','maintenance',
      ARRAY['content.review-census.window']),
    ('content.collect','content.collection.hourly','0 * * * *','maintenance',
      ARRAY['content.hosted-publication-retention.page','content.collect.page']),
    ('content.notice-retention','content.notice-retention.hourly','0 * * * *','maintenance',
      ARRAY['content.notice-retention.page']),
    ('content.board-rank.refresh','content.board-rank.every-10-minutes','*/10 * * * *','maintenance',
      ARRAY['content.board-rank.refresh.step']),
    ('content.discussion-classification.repair','content.discussion-classification.every-minute','* * * * *','maintenance',
      ARRAY['content.discussion-classification.repair.page']),
    ('content.ownDrafts.repair','content.ownDrafts.every-minute','* * * * *','maintenance',
      ARRAY['content.ownDrafts.repair.page']),
    ('content.realmSubject.census','content.realmSubject.census.minute','* * * * *','maintenance',
      ARRAY['content.realmSubject.repair.page','content.realmSubject.census.page']),
    ('content.conversation-activity.repair','content.conversation-activity.repair.each-minute','* * * * *','maintenance',
      ARRAY['content.conversation-activity.repair.page']),
    ('content.board-slow.recovery','content.board-slow.recovery.each-minute','* * * * *','maintenance',
      ARRAY['content.board-slow.recovery.page']),
    ('content.board-slow.retention','content.board-slow.retention.daily','0 2 * * *','maintenance',
      ARRAY['content.board-slow.retention.page']),
    ('content.publication-frequency.retention','content.publication-frequency.retention.every-minute','* * * * *','maintenance',
      ARRAY['content.publication-frequency.retention.page']),
    ('content.publication-frequency.shadow','content.publication-frequency.shadow.every-minute','* * * * *','maintenance',
      ARRAY['content.publication-frequency.shadow.settle','content.publication-frequency.shadow.prune']),
    ('content.video.process','content.video.process.every-minute','* * * * *','maintenance',
      ARRAY['content.video.process.page']),
    ('content.files.retire','content.files.retire.every-minute','* * * * *','maintenance',
      ARRAY['content.files.retire.page']),
    ('content.benchmark.execute','content.benchmark.execute.every-minute','* * * * *','maintenance',
      ARRAY['content.benchmark.execute.page']),
    ('content.moderation-directory.install','content.moderation-directory.each-minute','* * * * *','maintenance',
      ARRAY['content.moderation-directory.install-page']),
    ('content.feedRetentionSweep','content.feedRetention','0 * * * *','workflows',
      ARRAY['content.feedRetentionPage'])
$$;

-- Require the exact native occurrence and its serialized clock, queue and
-- closed context. No proof by registration or schedule name alone.
CREATE FUNCTION core.work_history_schedule(actual text, name text, queue text, slot text, envelope jsonb)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE stamp text:=envelope#>>'{json,0}'; context jsonb:=envelope#>'{json,1}'; config jsonb;
        meta jsonb:='{"values":{"0":["Date"]}}'::jsonb;
BEGIN
  IF stamp IS NULL OR stamp !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
     OR actual IS DISTINCT FROM 'sched-'||slot||'-'||stamp
     OR name !~ '^[A-Za-z][A-Za-z0-9_.-]{0,127}$' OR slot !~ '^[A-Za-z][A-Za-z0-9_.-]{0,159}$'
     OR queue NOT IN ('maintenance','workflows','media') THEN RETURN false; END IF;
  SELECT CASE WHEN octet_length(s.context)<=1024 THEN s.context::jsonb END INTO config
    FROM dbos.workflow_schedules s
   WHERE s.schedule_name=slot AND s.workflow_name=name AND s.application_name='rezics-kernel'
     AND s.queue_name=queue AND s.queue_partition_key IS NULL AND s.object_name IS NULL AND s.object_id IS NULL
     AND s.status='ACTIVE' AND coalesce(s.workflow_class_name,'')=''
     AND ((s.workflow_name='accounts.write-rate-expiry' AND s.schedule='* * * * *' AND s.queue_name='maintenance')
       OR EXISTS (SELECT FROM core.work_history_schedule_contract() c
           WHERE (c.workflow,c.slot,c.cron,c.queue)=(s.workflow_name,s.schedule_name,s.schedule,s.queue_name)))
     FOR SHARE;
  IF config IS NULL OR name='accounts.write-rate-expiry' AND jsonb_typeof(context)<>'object' THEN RETURN false; END IF;
  IF config='{"json":null,"meta":{"values":["undefined"]},"__dbos_serializer":"superjson"}'::jsonb THEN
    meta:='{"values":{"0":["Date"],"1":["undefined"]}}'::jsonb;
    IF context IS DISTINCT FROM 'null'::jsonb THEN RETURN false; END IF;
  ELSIF config IS DISTINCT FROM jsonb_build_object('json',context,'__dbos_serializer','superjson') THEN RETURN false;
  ELSIF name='accounts.write-rate-expiry' THEN
    IF context IS DISTINCT FROM jsonb_build_object('partition',(context->>'partition')::integer)
       OR (context->>'partition')::integer NOT BETWEEN 0 AND 4095
       OR slot IS DISTINCT FROM name||'.'||(context->>'partition') THEN RETURN false; END IF;
  ELSE RETURN false;
  END IF;
  RETURN envelope=jsonb_build_object('json',jsonb_build_array(stamp,context),'meta',meta,'__dbos_serializer','superjson');
END $$;

-- Main-only stores are optional on Platform. Resolve only the branch for
-- the actual job. Merely looking like a UUID never qualifies a payload.
CREATE FUNCTION core.work_history_job(actual text, name text, queue text, shard text, args jsonb)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE id uuid; turn bigint; owner text; task record; stamp text;
BEGIN
  IF name IN ('access.erasure','access.erasure.native') AND queue='maintenance' AND shard IS NULL THEN
    id:=(args->>0)::uuid;
    SELECT CASE WHEN name='access.erasure' THEN e.dispatch_turn ELSE p.dispatch_turn END INTO turn
      FROM access.erasure_native_progress p JOIN access.erasure e USING(route,account_id,version)
     WHERE p.progress_id=id AND p.version=1 AND p.account_id<>id FOR SHARE;
    RETURN FOUND AND args=jsonb_build_array(id) AND actual=
       CASE WHEN name='access.erasure' THEN 'erasure:' ELSE 'access-native:' END||id::text
       ||CASE WHEN turn=0 THEN '' ELSE ':turn:'||turn::text END;
  END IF;
  IF name='semantic.erasure.local' AND queue='effects' AND to_regclass('semantic.erasure_progress') IS NOT NULL THEN
    id:=(args#>>'{0,jobId}')::uuid;
    RETURN args=jsonb_build_array(jsonb_build_object('jobId',id))
      AND actual~('^semantic:erasure:'||id::text||'(:(ready|custody):[1-9][0-9]{0,15})?$')
      AND EXISTS (SELECT FROM semantic.erasure_progress p JOIN access.erasure e USING(route,account_id)
        WHERE p.job_id=id AND p.account_id<>id AND p.workflow_id=actual AND p.source_protocol=1
          AND p.at=e.at AND p.source_version=e.version AND shard='semantic_erasure_local:'||(p.route>>4)::text||':work'
        FOR SHARE);
  END IF;
  IF queue<>'governance' OR shard IS NOT NULL OR name NOT IN (
    'community.account-erasure.step','community.account-erasure.retention',
    'content.account-erasure.step','content.account-erasure.retention') THEN RETURN false; END IF;
  id:=(args->>0)::uuid;
  owner:=split_part(name,'.',1);
  IF owner='community' AND to_regclass('community.account_erasure_progress') IS NOT NULL THEN
    SELECT p.phase,p.step INTO task FROM community.account_erasure_progress p
      JOIN access.erasure e USING(route,account_id)
     WHERE p.job_id=id AND p.account_id<>id AND p.erased_at=e.at FOR SHARE;
  ELSIF owner='content' AND to_regclass('content.account_erasure_progress') IS NOT NULL THEN
    SELECT p.phase,p.step INTO task FROM content.account_erasure_progress p
      JOIN access.erasure e USING(route,account_id)
     WHERE p.job_id=id AND p.account_id<>id AND p.erased_at=e.at FOR SHARE;
  ELSE RETURN false; END IF;
  IF NOT FOUND THEN RETURN false; END IF;
  IF name=owner||'.account-erasure.step' THEN
    RETURN args=jsonb_build_array(id,task.step)
      AND actual=owner||'-account-erasure:'||id::text||':'||task.phase||':'||task.step::text;
  END IF;
  stamp:=args->>1;
  RETURN task.phase='complete' AND args=jsonb_build_array(id,stamp)
    AND stamp~'^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
    AND actual=owner||'-account-erasure:'||id::text
      ||CASE WHEN owner='community' THEN ':complete:'||task.step::text ELSE '' END||':retention:'||stamp;
END $$;

-- A completed step is an independent historical copy. Do not accept strings,
-- metadata, nested errors, optional fields or output rows by job name alone.
CREATE FUNCTION core.work_history_result(name text, step text, payload text)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE envelope jsonb; value jsonb; stamp text:='^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$';
BEGIN
  IF step='DBOS.sleep' THEN RETURN payload~'^[0-9]{1,16}$'; END IF;
  IF payload IS NOT NULL AND payload IS NOT JSON WITH UNIQUE KEYS THEN RETURN false; END IF;
  IF name LIKE 'content.%' AND name NOT LIKE 'content.account-erasure.%' THEN
    RETURN EXISTS (SELECT FROM core.work_history_schedule_contract() c
      WHERE c.workflow=name AND (step IS NULL OR step=ANY(c.steps)))
      AND (payload IS NULL OR payload::jsonb IN (
        '{"json":null,"meta":{"values":["undefined"]},"__dbos_serializer":"superjson"}',
        '{"json":null,"__dbos_serializer":"superjson"}',
        '{"json":true,"__dbos_serializer":"superjson"}',
        '{"json":false,"__dbos_serializer":"superjson"}'));
  END IF;
  IF step IS NOT NULL AND step NOT IN (
    'effect.run','effect.locator.done',
    'access.erasure.claim','access.erasure.post','access.erasure.advance',
    'access.erasure.native.claim','access.erasure.native.post','access.erasure.native-page',
    'DBOS.patch-access-erasure-dispatch','DBOS.patch-access-erasure-continue',
    'DBOS.patch-access-native-erasure-dispatch','DBOS.patch-access-native-erasure-continue',
    'semantic.erasure.local.step','semantic.erasure.custody.step','semantic.erasure.custody.defer',
    'DBOS.patch-semantic-erasure-active-turn','DBOS.patch-semantic-erasure-custody-due','DBOS.sleep',
    'community.account-erasure.run','community.account-erasure.retention-page',
    'content.account-erasure.run','content.account-erasure.retention-page',
    'kernel.workflowRetention.start','kernel.workflowRetention.batch','accounts.expireWriteRateCounters'
  ) THEN RETURN false; END IF;
  IF payload IS NULL THEN RETURN true; END IF;
  envelope:=payload::jsonb;
  IF envelope='{"json":null,"meta":{"values":["undefined"]},"__dbos_serializer":"superjson"}'::jsonb
    THEN RETURN true; END IF;
  value:=envelope->'json';
  IF value IS NULL OR envelope IS DISTINCT FROM jsonb_build_object('json',value,'__dbos_serializer','superjson')
    THEN RETURN false; END IF;
  IF value='null'::jsonb THEN RETURN true; END IF;
  IF name='kernel.workflowRetention' THEN
    IF step='kernel.workflowRetention.start' THEN
      RETURN value=jsonb_build_object('retentionDays',(value->>'retentionDays')::integer,
          'now',(value->>'now')::bigint,'applicationName','rezics-kernel')
        AND (value->>'retentionDays')::integer>=1 AND (value->>'now')::bigint>=0;
    END IF;
    RETURN jsonb_typeof(value)='number' AND value::text~'^[0-9]{1,5}$' AND value::text::integer<=60000;
  END IF;
  IF name='accounts.write-rate-expiry' THEN RETURN jsonb_typeof(value)='number' AND value::text~'^[0-9]{1,10}$'; END IF;
  IF name IN ('access.erasure','access.erasure.native') THEN
    RETURN value IN ('true','false','"owners"','"advanced"','"advanced-copy"','"pending-native-inventory"',
      '"pending-shared-custody"','"pending-handle-consumer"','"pending-native-consumer"');
  END IF;
  IF name='semantic.erasure.local' THEN
    IF step='semantic.erasure.local.step' THEN
      RETURN value=jsonb_build_object('changed',(value->>'changed')::boolean,'localComplete',(value->>'localComplete')::boolean,
        'rawKeys',(value->>'rawKeys')::integer,'bytes',(value->>'bytes')::integer)
        AND (value->>'rawKeys')::integer>=0 AND (value->>'bytes')::integer>=0;
    END IF;
    RETURN value='{"state":"complete"}'::jsonb OR (value->>'state'='pending'
      AND value->>'reason' IN ('local-cleanup','late-locator','source-progress','producer-contract-unavailable')
      AND (NOT value?'resumeLocal' OR value->'resumeLocal'='true')
      AND value-ARRAY['state','reason','resumeLocal']='{}'::jsonb);
  END IF;
  IF name IN ('community.account-erasure.retention','content.account-erasure.retention') THEN
    RETURN jsonb_typeof(value)='string' AND (value#>>'{}')~stamp;
  END IF;
  IF name IN ('community.account-erasure.step','content.account-erasure.step') THEN
    RETURN value-ARRAY['phase','step','delayMs','retentionAt','ratingDueAt']='{}'::jsonb
       AND value->>'phase' IN ('close','memberships','revisions','records','notices','rating','proof','complete',
         'favorites','slow-mode','publication-shadow','authored','manuscripts','knowledge','video','uploads',
         'reactions','poll-ballots','moderation')
       AND jsonb_typeof(value->'step')='number' AND (value->>'step')~'^[0-9]{1,16}$'
       AND (NOT value?'delayMs' OR (jsonb_typeof(value->'delayMs')='number' AND (value->>'delayMs')~'^[0-9]{1,10}$'))
       AND (value->>'retentionAt' IS NULL OR (value->>'retentionAt')~stamp)
       AND (value->>'ratingDueAt' IS NULL OR (value->>'ratingDueAt')~stamp);
  END IF;
  RETURN false;
END $$;

-- History's deferred writer owns attribution, including resource subjects,
-- same-transaction inverse roles and the anonymous report pair. Keep the
-- attested source immutable between that transaction and effect dispatch.
CREATE FUNCTION core.work_history_event_change() RETURNS trigger
  LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF (OLD.partition_no,OLD.epoch,OLD.position,OLD.event_seq,OLD.event_count,OLD.id,OLD.type,OLD.history_roles)
      IS DISTINCT FROM
     (NEW.partition_no,NEW.epoch,NEW.position,NEW.event_seq,NEW.event_count,NEW.id,NEW.type,NEW.history_roles)
     OR (NEW.payload_state<>'minimized' AND
         (OLD.subject,OLD.data,OLD.payload_state) IS DISTINCT FROM (NEW.subject,NEW.data,NEW.payload_state)) THEN
    PERFORM core.work_history_block('sdk-event-source-replaced');
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION core.work_history_event_guards() RETURNS boolean
  LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (SELECT count(*) FROM pg_trigger WHERE tgenabled='A' AND (tgrelid,tgname,tgfoid) IN (
    ('core.outbox'::regclass,'history_outbox_writer','core.history_require_writer()'::regprocedure),
    ('core.receipt'::regclass,'history_receipt_writer','core.history_require_writer()'::regprocedure),
    ('core.outbox'::regclass,'work_history_event_change','core.work_history_event_change()'::regprocedure)
  ))=3
$$;

-- Validate the original writer before either an open dispatch or an already
-- completed receipt can enter SDK custody. A declaration alone cannot prove
-- a slot. Its home must have an unbroken writer origin and the event must
-- already have committed under that origin.
CREATE FUNCTION core.work_history_event(actual text, queue text, shard text, args jsonb)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE event record; source bytea; ref record; n int:=0;
BEGIN
  IF pg_trigger_depth()=0 THEN RAISE EXCEPTION 'Native work history observer required'; END IF;
  IF NOT core.work_history_event_guards() THEN RETURN false; END IF;
  SELECT c.*,o.epoch,o.type,o.history_roles,t.variant INTO event
    FROM core.history_event_consumer c JOIN core.outbox o USING(partition_no,position,event_seq)
    JOIN core.history_writer_home h ON h.partition_no=o.partition_no AND h.epoch=o.epoch AND h.gap IS NULL
    JOIN core.partition p ON (p.partition_no,p.node,p.epoch)=(h.partition_no,h.node,h.epoch)
      AND p.write_state='active' AND p.moved_to IS NULL AND p.position>=o.position
    JOIN core.history_writer_policy policy ON policy.singleton
    JOIN core.history_registry registry ON registry.singleton AND registry.digest=policy.registry_digest
    JOIN core.history_writer_type t ON t.producer=o.type AND t.kind_id=0 AND t.observed AND t.approved
      AND t.variant=CASE
        WHEN o.history_roles BETWEEN 1 AND 64 THEN 'associated'
        WHEN o.history_roles=0 AND o.type='com.rezics.content.report.created.v1' THEN 'anonymous-report'
        WHEN o.history_roles=0 THEN 'technical'
      END
   WHERE c.workflow_id=actual AND actual='fx:'||o.epoch||':'||o.partition_no||':'||o.position||':'||o.event_seq||':'||c.consumer
     AND o.xmin<>pg_current_xact_id()::xid AND o.payload_state='present'
     AND ((queue IN ('effects','locator-effects','media','moderation-assessment') AND shard=c.consumer||':'||c.partition_no)
         OR (queue='governance' AND shard IS NULL))
     AND args=jsonb_build_array(c.consumer,jsonb_build_object('source','urn:rezics:log:'||o.partition_no||'.'||o.epoch,
       'sequence',lpad(o.position::text,19,'0'),'type',o.type))
     AND (t.variant<>'anonymous-report' OR o.subject IS NOT NULL)
     FOR SHARE OF c,o,h,p,policy,registry,t;
  IF NOT FOUND OR NOT (event.state='open' OR (event.state='completed' AND event.coordinate_only)) THEN RETURN false; END IF;
  IF event.variant='anonymous-report' AND NOT EXISTS (
      SELECT FROM core.history_writer_type WHERE producer='content.report.create' AND kind_id=2108
        AND variant='anonymous-report' AND approved AND observed FOR SHARE
    ) THEN RETURN false; END IF;
  source:=decode('0102','hex')||int2send(event.partition_no::smallint)||int8send(event.position)||int2send(event.event_seq::smallint);
  FOR ref IN SELECT account_route,account_id FROM core.history_locator WHERE partition_no=event.partition_no
      AND artifact_type='outbox-event/v1' AND locator=source ORDER BY account_route,account_id LIMIT 65 FOR SHARE LOOP
    n:=n+1;
    IF n>event.history_roles THEN RETURN false; END IF;
    IF event.state='open' THEN
      INSERT INTO core.work_history_coordinate VALUES(actual,sha256(uuid_send(ref.account_id)));
      PERFORM core.history_family_touch(ref.account_route,ref.account_id);
    END IF;
  END LOOP;
  IF n<>event.history_roles THEN RETURN false; END IF;
  IF n=0 AND event.state='open' THEN
    INSERT INTO core.work_history_coordinate VALUES(actual,''::bytea);
  END IF;
  RETURN true;
END $$;

CREATE FUNCTION core.work_history_confirm_event() RETURNS trigger
  LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM core.work_history_coordinate WHERE workflow_id=OLD.workflow_id) THEN RETURN NULL; END IF;
  IF TG_OP='UPDATE' AND NEW.state='completed' AND NEW.coordinate_only
    AND (OLD.partition_no,OLD.position,OLD.event_seq,OLD.consumer,OLD.workflow_id)
      =(NEW.partition_no,NEW.position,NEW.event_seq,NEW.consumer,NEW.workflow_id) THEN
    DELETE FROM core.work_history_coordinate WHERE workflow_id=OLD.workflow_id;
    PERFORM core.history_family_touch_artifact(OLD.partition_no,'outbox-event/v1',
      decode('0102','hex')||int2send(OLD.partition_no::smallint)||int8send(OLD.position)||int2send(OLD.event_seq::smallint));
  ELSIF TG_OP='DELETE' OR OLD IS DISTINCT FROM NEW THEN
    PERFORM core.work_history_block('sdk-coordinate-receipt-changed');
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION core.work_history_child(parent text, child text) RETURNS boolean
  LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$
  SELECT parent<>child AND split_part(parent,':',1) IN ('community-account-erasure','content-account-erasure')
    AND split_part(parent,':',1)=split_part(child,':',1)
    AND split_part(parent,':',2)=split_part(child,':',2)
    AND EXISTS (SELECT FROM core.work_history_sdk WHERE actual=sha256(convert_to(parent,'UTF8')) AND kind='job')
$$;

-- Called by the SDK's deferred physical triggers, in the writer transaction.
-- Read through fixed keys, before a later SDK purge can hide first admission.
-- The trigger argument is the actual changed tuple, not a last-write snapshot.
CREATE FUNCTION core.work_history_capture(
  family text, operation text, id text, payload text, detail text, child text, incomplete boolean
) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  key bytea:=sha256(convert_to(id,'UTF8'));
  prior core.work_history_sdk;
  meta jsonb; descriptor bytea; raw text; input_digest bytea; envelope jsonb; args jsonb;
  status record; first boolean; kind text:='unbound'; w core.history_work;
  failure text:='sdk-owner-unmapped';
BEGIN
  IF pg_trigger_depth()=0 THEN RAISE EXCEPTION 'Native work history observer required'; END IF;
  IF family='workflow_writer_fence_domain' THEN
    PERFORM core.work_history_block('sdk-restored-generation');
    RETURN;
  END IF;
  IF key IS NULL THEN
    PERFORM core.work_history_block('sdk-copy-out-of-bounds');
    RETURN;
  END IF;
  SELECT a.* INTO prior FROM core.work_history_sdk a WHERE a.actual=key;
  first:=NOT FOUND;
  IF first AND (operation<>'INSERT' OR family NOT IN ('workflow_status','workflow_input')) THEN
    PERFORM core.work_history_block('sdk-orphan-copy');
    RETURN;
  END IF;
  IF first THEN
    SELECT s.name,s.queue_name,s.queue_partition_key,s.schedule_name,s.parent_workflow_id,s.creator_xid,
           CASE WHEN octet_length(i.inputs)<=65536 THEN i.inputs END AS inputs INTO status
      FROM dbos.workflow_status s JOIN dbos.workflow_input i USING(workflow_uuid)
      JOIN dbos.workflow_writer_fences f USING(workflow_uuid)
     WHERE s.workflow_uuid=id AND s.application_name='rezics-kernel' AND s.serialization='js_superjson'
       AND s.xmin=i.xmin AND s.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)
       AND f.generation=1 AND f.closure_id IS NULL;
    IF NOT FOUND OR status.inputs IS NULL THEN
      PERFORM core.work_history_block('sdk-original-input-unverified');
      RETURN;
    END IF;
    raw:=status.inputs;
    input_digest:=sha256(convert_to(raw,'UTF8'));
    descriptor:=sha256(convert_to(jsonb_build_array(status.name,status.queue_name,status.queue_partition_key,
         status.schedule_name,status.parent_workflow_id)::text,'UTF8'));
    IF raw IS NOT JSON WITH UNIQUE KEYS THEN
      PERFORM core.work_history_block('sdk-input-format-unverified');
      RETURN;
    END IF;
    envelope:=raw::jsonb;
    args:=envelope->'json';
    IF status.schedule_name IS NOT NULL THEN
      IF status.queue_partition_key IS NULL AND status.parent_workflow_id IS NULL
        AND core.work_history_schedule(id,status.name,status.queue_name,status.schedule_name,envelope) THEN
        kind:='job';
      ELSE failure:='sdk-schedule-origin-unverified'; END IF;
    ELSIF jsonb_typeof(args) IS DISTINCT FROM 'array'
      OR envelope IS DISTINCT FROM jsonb_build_object('json',args,'__dbos_serializer','superjson') THEN
      failure:='sdk-input-format-unverified';
    ELSIF status.name='effect' THEN
      IF status.parent_workflow_id IS NULL AND core.work_history_event(id,status.queue_name,status.queue_partition_key,args)
        THEN kind:='coordinate';
      ELSE failure:='sdk-event-origin-unverified'; END IF;
    ELSIF core.work_history_job(id,status.name,status.queue_name,status.queue_partition_key,args) THEN
      kind:='job';
    ELSE
      SELECT h.* INTO w FROM core.history_work h
       WHERE h.request IS NOT NULL AND octet_length(h.request->>'workflowId')<=1024
         AND h.request->>'workflowId'=id
       ORDER BY h.partition_no,h.work_id LIMIT 1 FOR SHARE;
      IF FOUND THEN
        failure:='sdk-source-mismatch';
        IF w.admitted AND core.work_history_scope(w)
          AND w.request->>'queue'=status.queue_name AND w.request->>'workflowName'=status.name
          AND w.request->>'queuePartitionKey' IS NOT DISTINCT FROM status.queue_partition_key
          AND args=coalesce(w.request->'arguments',jsonb_build_array(w.request->'input'))
          AND status.parent_workflow_id IS NULL
          AND (CASE w.owner
            WHEN 'access.agent-identity' THEN w.partition_no=0 AND EXISTS (
              SELECT FROM core.agent_identity_work x
               WHERE x.custody_id=w.work_id AND x.workflow_id=id AND x.creation_captured
                 AND x.receiver_xid=pg_current_xact_id() AND x.request_digest=w.request_digest
                 AND x.accounts=w.scope->'accounts' FOR SHARE)
            WHEN 'library.members-preparation' THEN EXISTS (
              SELECT FROM core.operational_work_original x
               WHERE x.partition_no=w.source_partition AND x.custody_id=w.work_id AND x.workflow_id=id
                 AND x.transaction_id=w.source_transaction AND x.creation_captured AND x.request_digest=w.request_digest
                 AND x.sdk_input_digest=sha256(convert_to(raw,'UTF8')) AND x.sdk_creator=status.creator_xid
                 AND x.intent=w.request AND x.scope=w.scope FOR SHARE)
            ELSE w.partition_no=0 AND w.work_id::text=id
          END) THEN
          kind:='scoped';
        END IF;
      END IF;
    END IF;
    IF kind='scoped' THEN
      INSERT INTO core.work_history_sdk
        VALUES(key,descriptor,input_digest,kind,w.work_id,w.source_partition,w.source_transaction,w.request_digest,
          sha256(convert_to(jsonb_build_array(w.owner,w.scope,w.request)::text,'UTF8')))
        ON CONFLICT DO NOTHING;
      IF NOT FOUND THEN PERFORM core.work_history_block('sdk-custody-conflict'); RETURN; END IF;
      PERFORM core.work_history_receive(w.work_id);
    ELSE
      INSERT INTO core.work_history_sdk(actual,descriptor,input_digest,kind) VALUES(key,descriptor,input_digest,kind);
      IF kind='unbound' THEN PERFORM core.work_history_block(failure); RETURN; END IF;
    END IF;
  ELSE
    descriptor:=prior.descriptor;
    input_digest:=prior.input_digest;
    kind:=prior.kind;
  END IF;
  IF NOT first AND kind='scoped' AND EXISTS (
    SELECT FROM core.history_work WHERE partition_no=0 AND work_id=prior.work_id AND absence_verified
  ) THEN
    PERFORM core.work_history_block('sdk-write-after-retirement');
    RETURN;
  END IF;
  IF family='workflow_status' THEN
    meta:=child::jsonb;
    IF incomplete OR descriptor IS DISTINCT FROM sha256(convert_to(
         jsonb_build_array(payload,detail,meta->0,meta->1,meta->2)::text,'UTF8'))
       OR (meta->>2 IS NULL AND meta->>3 IS NOT NULL AND meta->>3 !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
       OR (meta->>2 IS NOT NULL AND (core.work_history_child(meta->>2,id) IS NOT TRUE
           OR meta->>3 IS DISTINCT FROM 'rezics-kernel::'||(meta->>2)||':'||split_part(meta->>3,':',-1)
           OR split_part(meta->>3,':',-1)!~'^[0-9]{1,10}$'))
       OR (NOT first AND operation='INSERT' AND kind='scoped') THEN
      PERFORM core.work_history_block('sdk-status-unbound');
    END IF;
  ELSIF family='workflow_input' THEN
    IF input_digest IS DISTINCT FROM sha256(convert_to(payload,'UTF8')) THEN
      PERFORM core.work_history_block('sdk-input-replaced');
    END IF;
  ELSIF kind='scoped' THEN
    -- Only this execution's owning history minimizer may attest physical
    -- retirement. Never transfer authority to an unverified child.
    IF child IS NOT NULL THEN PERFORM core.work_history_block('sdk-child-unbound'); END IF;
  ELSIF kind IN ('job','coordinate') THEN
    IF incomplete OR family NOT IN ('workflow_output','operation_outputs') THEN
      PERFORM core.work_history_block('sdk-copy-unowned');
    ELSIF child IS NOT NULL THEN
      IF detail IS DISTINCT FROM 'DBOSClient.enqueue' OR payload IS NOT NULL
          OR core.work_history_child(id,child) IS NOT TRUE
          OR NOT EXISTS (SELECT FROM core.work_history_sdk a WHERE a.actual=sha256(convert_to(child,'UTF8')) AND a.kind='job')
        THEN PERFORM core.work_history_block('sdk-child-unbound'); END IF;
    ELSIF NOT EXISTS (SELECT FROM dbos.workflow_status s WHERE s.workflow_uuid=id
       AND core.work_history_result(s.name,detail,payload)) THEN
      PERFORM core.work_history_block('sdk-step-output-unverified');
    END IF;
  END IF;
EXCEPTION WHEN data_exception THEN
  -- Unknown serialization or malformed metadata is a permanent coverage
  -- obligation. Do not roll back an unrelated application's committed copy.
  PERFORM core.work_history_block('sdk-copy-invalid');
END $$;

CREATE INDEX work_history_locator_prefix ON core.history_locator(partition_no) WHERE artifact_type='durable-work/v1';

-- Synchronize the native bind and the source trigger installation. Writers
-- waiting for installation either see the active observer or record a miss.
LOCK TABLE core.outbox, core.history_work, core.history_locator, core.history_event_consumer,
  core.agent_identity_work, core.operational_work_original IN SHARE ROW EXCLUSIVE MODE;

SELECT dbos.bind_workflow_history('core.work_history_capture(text,text,text,text,text,text,boolean)'::regprocedure);

INSERT INTO core.work_history_installation(installation,restore_generation,source_origin,gap)
SELECT h.installation,h.restore_generation,
  NOT EXISTS (SELECT FROM core.history_work) AND NOT EXISTS (SELECT FROM core.agent_identity_work)
    AND NOT EXISTS (SELECT FROM core.operational_work_original)
    AND NOT EXISTS (SELECT FROM core.history_locator WHERE artifact_type='durable-work/v1'),CASE
  WHEN NOT h.origin THEN 'sdk-origin-unverified'
  WHEN h.missed OR EXISTS (SELECT FROM dbos.workflow_writer_fences) THEN 'sdk-before-binding'
  WHEN h.restore_generation<>d.restore_generation THEN 'sdk-restored-generation'
  WHEN EXISTS (SELECT FROM core.history_work) OR EXISTS (SELECT FROM core.agent_identity_work)
    OR EXISTS (SELECT FROM core.operational_work_original) THEN 'sdk-source-before-binding'
  END
FROM dbos.workflow_history_control h JOIN dbos.workflow_writer_fence_domain d USING(singleton)
WHERE h.singleton;

CREATE CONSTRAINT TRIGGER work_history_enroll AFTER INSERT ON core.history_work
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION core.work_history_enroll();
CREATE TRIGGER work_history_watch AFTER UPDATE OR DELETE ON core.history_work
  FOR EACH ROW EXECUTE FUNCTION core.work_history_watch();
CREATE TRIGGER work_history_event_change AFTER UPDATE ON core.outbox
  FOR EACH ROW EXECUTE FUNCTION core.work_history_event_change();
ALTER TABLE core.outbox ENABLE ALWAYS TRIGGER work_history_event_change;
CREATE TRIGGER work_history_confirm_event AFTER UPDATE OR DELETE ON core.history_event_consumer
  FOR EACH ROW EXECUTE FUNCTION core.work_history_confirm_event();
CREATE CONSTRAINT TRIGGER work_history_locator_insert AFTER INSERT ON core.history_locator
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.artifact_type='durable-work/v1')
  EXECUTE FUNCTION core.work_history_locator();
CREATE TRIGGER work_history_locator_update AFTER UPDATE OF partition_no,account_id,account_route,artifact_type,locator,roles
  ON core.history_locator FOR EACH ROW WHEN (OLD.artifact_type='durable-work/v1' OR NEW.artifact_type='durable-work/v1')
  EXECUTE FUNCTION core.work_history_locator();
CREATE TRIGGER work_history_locator_delete AFTER DELETE ON core.history_locator
  FOR EACH ROW WHEN (OLD.artifact_type='durable-work/v1') EXECUTE FUNCTION core.work_history_locator();
ALTER TABLE core.history_locator ENABLE ALWAYS TRIGGER work_history_locator_insert;
ALTER TABLE core.history_locator ENABLE ALWAYS TRIGGER work_history_locator_update;
ALTER TABLE core.history_locator ENABLE ALWAYS TRIGGER work_history_locator_delete;
ALTER TABLE core.history_work ENABLE ALWAYS TRIGGER work_history_enroll;
ALTER TABLE core.history_work ENABLE ALWAYS TRIGGER work_history_watch;
ALTER TABLE core.history_event_consumer ENABLE ALWAYS TRIGGER work_history_confirm_event;

DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['work_history_installation','work_history_sdk','work_history_original',
                               'work_history_unreceived','work_history_coordinate'] LOOP
    EXECUTE format('CREATE TRIGGER work_history_preserve BEFORE INSERT OR UPDATE OR DELETE ON core.%I
                    FOR EACH ROW EXECUTE FUNCTION core.work_history_preserve()',name);
    EXECUTE format('CREATE TRIGGER work_history_preserve_truncate BEFORE TRUNCATE ON core.%I
                    FOR EACH STATEMENT EXECUTE FUNCTION core.work_history_preserve()',name);
    EXECUTE format('ALTER TABLE core.%I ENABLE ALWAYS TRIGGER work_history_preserve',name);
    EXECUTE format('ALTER TABLE core.%I ENABLE ALWAYS TRIGGER work_history_preserve_truncate',name);
  END LOOP;
END $$;

CREATE FUNCTION core.work_history_guards() RETURNS boolean
  LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT core.work_history_event_guards()
    AND EXISTS (SELECT FROM dbos.workflow_history_control h WHERE singleton AND version=1
      AND h.receiver='core.work_history_capture(text,text,text,text,text,text,boolean)'::regprocedure)
    AND (SELECT count(*) FROM pg_trigger WHERE tgrelid='dbos.workflow_history_control'::regclass AND tgenabled='A'
      AND tgname IN ('preserve_workflow_history','preserve_workflow_history_truncate')
      AND tgfoid='dbos.preserve_workflow_history()'::regprocedure)=2
    AND (SELECT count(*) FROM pg_trigger WHERE tgname='observe_workflow_history' AND tgenabled='A'
     AND tgfoid='dbos.observe_workflow_history()'::regprocedure AND tgdeferrable AND tginitdeferred
     AND tgrelid IN ('dbos.workflow_status'::regclass,'dbos.workflow_input'::regclass,'dbos.workflow_output'::regclass,
       'dbos.operation_outputs'::regclass,'dbos.workflow_events'::regclass,'dbos.workflow_events_history'::regclass,
       'dbos.notifications'::regclass,'dbos.streams'::regclass,'dbos.workflow_writer_fence_domain'::regclass))=9
    AND (SELECT count(*) FROM pg_trigger WHERE tgenabled='A' AND (tgrelid,tgname,tgfoid) IN (
      ('core.history_work'::regclass,'work_history_enroll','core.work_history_enroll()'::regprocedure),
      ('core.history_work'::regclass,'work_history_watch','core.work_history_watch()'::regprocedure),
      ('core.history_event_consumer'::regclass,'work_history_confirm_event','core.work_history_confirm_event()'::regprocedure)
    ))=3
    AND (SELECT count(*) FROM pg_trigger WHERE tgenabled='A' AND tgrelid='core.history_locator'::regclass
      AND tgfoid='core.work_history_locator()'::regprocedure
      AND tgname IN ('work_history_locator_insert','work_history_locator_update','work_history_locator_delete'))=3
    AND (SELECT count(*) FROM pg_trigger WHERE tgenabled='A'
      AND tgname IN ('work_history_preserve','work_history_preserve_truncate')
      AND tgfoid='core.work_history_preserve()'::regprocedure AND tgrelid IN (
        'core.work_history_installation'::regclass,'core.work_history_sdk'::regclass,'core.work_history_original'::regclass,
        'core.work_history_coordinate'::regclass,'core.work_history_unreceived'::regclass))=10
$$;

-- Run separately on the quiesced source and target. A fresh target does not
-- certify the source, and this installation is never copied to the peer.
CREATE FUNCTION core.work_history_transfer_clean() RETURNS boolean
  LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT core.work_history_guards() AND EXISTS (
      SELECT FROM core.work_history_installation i JOIN dbos.workflow_history_control h USING(singleton,installation,restore_generation)
        JOIN dbos.workflow_writer_fence_domain d USING(singleton,restore_generation)
       WHERE i.singleton AND i.source_origin AND i.gap IS NULL AND h.version=1 AND h.origin AND NOT h.missed
         AND h.receiver='core.work_history_capture(text,text,text,text,text,text,boolean)'::regprocedure)
    AND NOT EXISTS (SELECT FROM dbos.workflow_writer_fences)
    AND NOT EXISTS (SELECT FROM core.work_history_sdk)
    AND NOT EXISTS (SELECT FROM core.work_history_original)
    AND NOT EXISTS (SELECT FROM core.work_history_unreceived)
    AND NOT EXISTS (SELECT FROM core.work_history_coordinate)
    AND NOT EXISTS (SELECT FROM core.history_work)
    AND NOT EXISTS (SELECT FROM core.agent_identity_work)
    AND NOT EXISTS (SELECT FROM core.operational_work_original)
$$;

-- migrate:down
DO $$ BEGIN RAISE EXCEPTION 'Cannot remove the original SDK history boundary'; END $$;
