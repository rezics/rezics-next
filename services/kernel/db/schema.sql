--
-- PostgreSQL database dump
--



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: core; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA core;


--
-- Name: editorial; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA editorial;


--
-- Name: btree_gist; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;


--
-- Name: EXTENSION btree_gist; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION btree_gist IS 'support for indexing common datatypes in GiST';


--
-- Name: history_store_kind; Type: TYPE; Schema: core; Owner: -
--

CREATE TYPE core.history_store_kind AS ENUM (
    'kernel'
);


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: subject_cleanup_v1; Type: TABLE; Schema: core; Owner: -
--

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
    CONSTRAINT subject_cleanup_v1_home_check CHECK (((home >= 0) AND (home <= 4095))),
    CONSTRAINT subject_cleanup_v1_privacy_through_check CHECK ((privacy_through >= 0))
);


--
-- Name: advance_subject_cleanup_v1(integer); Type: FUNCTION; Schema: core; Owner: -
--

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


--
-- Name: agent_identity_history_copy_guard(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.agent_identity_history_copy_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r record; n integer := 0; phase text;
BEGIN
 IF TG_OP<>'INSERT' THEN
   RAISE EXCEPTION 'Original Agent identity copy requires native retention discharge' USING ERRCODE='23514';
 END IF;
 -- SHARE the restore/routing generation and exact home through native COMMIT.
 PERFORM 1 FROM core.history_family_domain WHERE singleton AND generation=NEW.domain_generation FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Agent identity history domain changed' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM core.partition WHERE partition_no=NEW.partition_no AND write_state='active'
   AND epoch=NEW.receiver_epoch AND epoch=NEW.source_epoch AND position=NEW.source_position FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Agent identity history home changed' USING ERRCODE='23514'; END IF;
 -- Every technical association is enrolled under the actual copy's complete native role union.
 FOR r IN SELECT account_route,account_id,state FROM core.history_locator
   WHERE partition_no=NEW.partition_no AND artifact_type=NEW.artifact_type AND locator=NEW.locator
   ORDER BY account_route,account_id LIMIT 65 FOR SHARE
 LOOP
   n:=n+1;
   IF n>64 OR r.state<>'pending' THEN
     RAISE EXCEPTION 'Agent identity history role union unavailable' USING ERRCODE='23514';
   END IF;
   SELECT s.phase INTO STRICT phase FROM core.history_seal s
     WHERE s.partition_no=NEW.partition_no AND s.account_route=r.account_route AND s.account_id=r.account_id FOR SHARE;
   IF phase<>'open' THEN RAISE EXCEPTION 'history account partition is sealed' USING ERRCODE='23514'; END IF;
 END LOOP;
 IF n=0 THEN RAISE EXCEPTION 'Agent identity history role union unavailable' USING ERRCODE='23514'; END IF;
 PERFORM core.history_family_touch_artifact(NEW.partition_no,NEW.artifact_type,NEW.locator);
 RETURN NEW;
END; $$;


--
-- Name: agent_identity_inventory_copy_guard(); Type: FUNCTION; Schema: core; Owner: -
--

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


--
-- Name: agent_identity_inventory_guard(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.agent_identity_inventory_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE s access.agent_identity_intent;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Original identity inventory requires owner discharge' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
   SELECT * INTO s FROM access.agent_identity_intent WHERE route=NEW.source_route AND account_id=NEW.source_account_id
     AND direction=NEW.source_direction AND receipt_id=NEW.source_receipt_id AND xmin::text=pg_current_xact_id()::text FOR SHARE;
   IF NOT FOUND OR NEW.state<>'declared' OR NEW.generation<>1 OR
     (NEW.partition_no,NEW.source_digest,NEW.source_epoch,NEW.source_position,NEW.source_transaction_id,
      NEW.native_command_kind,NEW.native_principal_id,NEW.native_receipt_key) IS DISTINCT FROM
     (s.source_partition,s.intent_digest,s.source_epoch,s.source_position,s.source_transaction_id,
      s.native_command_kind,s.requested_by,s.native_receipt_key) THEN
     RAISE EXCEPTION 'Inventory requires its original native source writer' USING ERRCODE='23514';
   END IF;
   RETURN NEW;
 END IF;
 -- The serializer closes once, in the original creation transaction. Late hooks cannot reopen it.
 PERFORM 1 FROM core.agent_identity_inventory WHERE partition_no=OLD.partition_no AND source_route=OLD.source_route
   AND source_account_id=OLD.source_account_id AND source_direction=OLD.source_direction AND source_receipt_id=OLD.source_receipt_id
   AND xmin::text=pg_current_xact_id()::text;
 IF OLD.state='declared' AND NEW.state='sealed' AND FOUND AND
   (to_jsonb(NEW)-ARRAY['state','expected_locators','expected_event_types'])=
   (to_jsonb(OLD)-ARRAY['state','expected_locators','expected_event_types']) THEN RETURN NEW; END IF;
 -- A real later SDK enrollment must serialize with the SAME inventory lock and invalidate the cut.
 IF pg_trigger_depth()>1 AND NEW.generation=OLD.generation+1 AND
   (to_jsonb(NEW)-'generation')=(to_jsonb(OLD)-'generation') THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Original identity inventory is immutable' USING ERRCODE='23514';
END; $$;


--
-- Name: agent_identity_receiving_enrollment(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.agent_identity_receiving_enrollment() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE old_locator bytea; new_locator bytea;
BEGIN
 IF TG_TABLE_NAME='history_locator' THEN
   IF TG_OP<>'INSERT' THEN
     PERFORM core.agent_identity_touch_receiving(OLD.partition_no,OLD.artifact_type,OLD.locator);
   END IF;
   IF TG_OP<>'DELETE' AND (TG_OP='INSERT' OR
      (NEW.partition_no,NEW.artifact_type,NEW.locator) IS DISTINCT FROM (OLD.partition_no,OLD.artifact_type,OLD.locator)) THEN
     PERFORM core.agent_identity_touch_receiving(NEW.partition_no,NEW.artifact_type,NEW.locator);
   END IF;
 ELSE
   IF TG_OP<>'INSERT' THEN
     old_locator:=decode('0102','hex') || substring(int4send(OLD.partition_no) from 3 for 2) || int8send(OLD.position) ||
       substring(int4send(OLD.event_seq) from 3 for 2);
     PERFORM core.agent_identity_touch_receiving(OLD.partition_no,'outbox-event/v1',old_locator);
   END IF;
   IF TG_OP<>'DELETE' THEN
     new_locator:=decode('0102','hex') || substring(int4send(NEW.partition_no) from 3 for 2) || int8send(NEW.position) ||
       substring(int4send(NEW.event_seq) from 3 for 2);
     IF TG_OP='INSERT' OR (NEW.partition_no,new_locator) IS DISTINCT FROM (OLD.partition_no,old_locator) THEN
       PERFORM core.agent_identity_touch_receiving(NEW.partition_no,'outbox-event/v1',new_locator);
     END IF;
   END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END; $$;


--
-- Name: agent_identity_recovery_copy_guard(); Type: FUNCTION; Schema: core; Owner: -
--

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


--
-- Name: agent_identity_recovery_inventory_guard(); Type: FUNCTION; Schema: core; Owner: -
--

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


--
-- Name: agent_identity_sdk_obligation_guard(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.agent_identity_sdk_obligation_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE i core.agent_identity_inventory; s access.agent_identity_intent;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'SDK obligation requires real receiving discharge' USING ERRCODE='23514'; END IF;
 SELECT * INTO STRICT i FROM core.agent_identity_inventory WHERE partition_no=NEW.partition_no AND source_route=NEW.source_route
   AND source_account_id=NEW.source_account_id AND source_direction=NEW.source_direction AND source_receipt_id=NEW.source_receipt_id
   FOR UPDATE;
 IF TG_OP='INSERT' THEN
   SELECT * INTO STRICT s FROM access.agent_identity_intent WHERE route=i.source_route AND account_id=i.source_account_id
     AND direction=i.source_direction AND receipt_id=i.source_receipt_id AND xmin::text=pg_current_xact_id()::text;
   IF i.state<>'declared' OR NEW.generation<>i.generation OR NEW.workflow_id<>s.workflow_id OR NEW.delivery_key<>s.delivery_key OR
      (NEW.handoff_partition,NEW.handoff_epoch,NEW.handoff_position,NEW.handoff_transaction_id,NEW.handoff_event_type) IS DISTINCT FROM
      (CASE WHEN s.direction='account-agent.verify' THEN s.decision_route ELSE s.source_partition END,
       CASE WHEN s.direction='account-agent.verify' THEN s.decision_epoch ELSE s.source_epoch END,
       CASE WHEN s.direction='account-agent.verify' THEN s.decision_position ELSE s.source_position END,
       CASE WHEN s.direction='account-agent.verify' THEN s.decision_transaction_id ELSE s.source_transaction_id END,
       CASE WHEN s.direction='account-agent.verify' THEN 'com.rezics.access.agent-verification.approved.v1'
            ELSE 'com.rezics.access.agent-verification.reversing.v1' END) THEN
     RAISE EXCEPTION 'SDK obligation requires original receipt and known enqueue handoff' USING ERRCODE='23514';
   END IF;
 ELSE
   IF (to_jsonb(NEW)-'generation') IS DISTINCT FROM (to_jsonb(OLD)-'generation') OR NEW.generation<>OLD.generation+1 THEN
     RAISE EXCEPTION 'SDK obligation binding is immutable' USING ERRCODE='23514';
   END IF;
   UPDATE core.agent_identity_inventory SET generation=generation+1
     WHERE partition_no=NEW.partition_no AND source_route=NEW.source_route AND source_account_id=NEW.source_account_id
       AND source_direction=NEW.source_direction AND source_receipt_id=NEW.source_receipt_id;
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: agent_identity_touch_receiving(integer, text, bytea); Type: FUNCTION; Schema: core; Owner: -
--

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


--
-- Name: bump_publication_authority(integer); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.bump_publication_authority(home integer) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  writer xid8 := pg_current_xact_id();
BEGIN
  -- The epoch identifies a committed change. Only a tuple already written
  -- by this transaction can cover another invalidation of the same home.
  IF EXISTS (SELECT FROM core.publication_authority_epoch AS authority
    WHERE home_no=home AND writer_xid=writer AND authority.xmin=writer::xid) THEN
    RETURN;
  END IF;
  UPDATE core.publication_authority_epoch
     SET epoch=epoch+1,writer_xid=writer
   WHERE home_no=home;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Publication authority home is not installed' USING ERRCODE='23514';
  END IF;
END;
$$;


--
-- Name: bump_publication_authority_route_row(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.bump_publication_authority_route_row() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  route_value integer;
BEGIN
  IF TG_OP='DELETE' THEN
    route_value := (to_jsonb(OLD)->>'route')::integer;
  ELSE
    route_value := (to_jsonb(NEW)->>'route')::integer;
  END IF;
  PERFORM core.bump_publication_authority(route_value / 16);
  IF TG_OP='DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: capture_partition_coverage(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.capture_partition_coverage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE was_active boolean := false; is_active boolean := false; affected_node bytea;
BEGIN
  IF TG_OP='UPDATE' AND ROW(OLD.partition_no,OLD.node COLLATE "C",OLD.write_state,OLD.moved_to,OLD.epoch)
    IS NOT DISTINCT FROM ROW(NEW.partition_no,NEW.node COLLATE "C",NEW.write_state,NEW.moved_to,NEW.epoch)
  THEN RETURN NULL; END IF;
  IF TG_OP<>'INSERT' THEN
    was_active := OLD.partition_no BETWEEN 0 AND 4095 AND OLD.write_state='active' AND OLD.moved_to IS NULL;
  END IF;
  IF TG_OP<>'DELETE' THEN
    is_active := NEW.partition_no BETWEEN 0 AND 4095 AND NEW.write_state='active' AND NEW.moved_to IS NULL;
  END IF;

  PERFORM 1 FROM core.partition_coverage WHERE singleton FOR UPDATE;
  IF was_active AND (NOT is_active OR OLD.node COLLATE "C" IS DISTINCT FROM NEW.node COLLATE "C") THEN
    affected_node := sha256(convert_to(OLD.node,'UTF8'));
    UPDATE core.partition_coverage_node n SET active_count=n.active_count-1 WHERE n.node_key=affected_node;
    DELETE FROM core.partition_coverage_node n WHERE n.node_key=affected_node AND n.active_count=0;
  END IF;
  IF is_active AND (NOT was_active OR OLD.node COLLATE "C" IS DISTINCT FROM NEW.node COLLATE "C") THEN
    INSERT INTO core.partition_coverage_node AS n(node_key,node,active_count)
    VALUES (sha256(convert_to(NEW.node,'UTF8')),NEW.node,1)
    ON CONFLICT (node_key) DO UPDATE SET active_count=n.active_count+1,
      node=CASE WHEN n.node=EXCLUDED.node THEN n.node END;
  END IF;
  PERFORM core.refresh_partition_coverage();
  RETURN NULL;
END; $$;


--
-- Name: capture_subject_retention_page_v1(bigint, integer, integer); Type: FUNCTION; Schema: core; Owner: -
--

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


--
-- Name: check_agent_identity_history(uuid, jsonb, jsonb, jsonb, text); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.check_agent_identity_history(p_custody uuid, p_binding jsonb, p_authority jsonb, p_writer jsonb, p_phase text) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE m core.agent_identity_work; roles jsonb; n integer; valid_roles boolean; b jsonb; a jsonb; w record;
BEGIN
 SELECT * INTO STRICT m FROM core.agent_identity_work WHERE custody_id=p_custody FOR SHARE;
 IF NOT m.creation_captured OR m.source IS NULL OR m.request_digest IS NULL OR p_authority IS NULL OR
    p_writer IS NULL OR p_phase IS NULL OR p_phase NOT IN ('readiness','closure') OR
    p_binding->>'kind' IS DISTINCT FROM 'access.agent-identity.sdk-retirement/v1' OR
    p_binding->>'custodyId' IS DISTINCT FROM m.custody_id::text OR
    p_binding->>'workflowId' IS DISTINCT FROM m.workflow_id OR
    p_binding->>'requestDigest' IS DISTINCT FROM encode(m.request_digest,'hex') OR
    p_binding->'source' IS DISTINCT FROM m.source OR
    m.source_key::jsonb IS DISTINCT FROM jsonb_build_array(p_authority->'reference'->'receipt'->>'kind',
      p_authority->'reference'->'receipt'->>'account',p_authority->'reference'->'receipt'->>'receipt') OR
    p_binding->'receiver' IS DISTINCT FROM jsonb_build_object('partition',0,'epoch',m.receiver_epoch,
       'generation',m.receiver_generation::text,'writerVersion',1) OR
    p_writer->>'workflowID' IS DISTINCT FROM m.workflow_id OR
    p_authority->'reference'->'barrier' IS DISTINCT FROM p_binding->'barrier' OR
    (p_authority->'reference'->'source'->>'partition')::integer IS DISTINCT FROM 0 OR
    (p_authority->'reference'->'source'->>'epoch')::integer IS DISTINCT FROM (m.source->>'epoch')::integer OR
    p_authority->'reference'->'source'->>'position' IS DISTINCT FROM m.source->>'position' OR
    p_authority->'reference'->'source'->>'transactionId' IS DISTINCT FROM m.source->>'transactionId' OR
    p_authority->'reference'->>'sourceDigest' IS DISTINCT FROM m.source->>'digest' OR
    (m.history_authority IS NOT NULL AND m.history_authority IS DISTINCT FROM p_authority) THEN
   RAISE EXCEPTION 'identity History original binding changed' USING ERRCODE='23514';
 END IF;
 PERFORM 1 FROM core.partition p,core.history_family_domain d WHERE p.partition_no=0 AND p.write_state='active' AND p.moved_to IS NULL
   AND p.epoch=m.receiver_epoch AND d.singleton AND d.generation=m.receiver_generation FOR SHARE OF p,d;
 IF NOT FOUND THEN RAISE EXCEPTION 'identity History receiving custody changed' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM core.history_work WHERE partition_no=0 AND work_id=m.custody_id
   AND owner='access.agent-identity' AND request_digest=m.request_digest FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'identity History original work changed' USING ERRCODE='23514'; END IF;
 SELECT jsonb_agg(jsonb_build_object('accountRoute',account_route,'accountId',account_id,'roles',original_roles.roles)
   ORDER BY account_route,account_id),count(*),bool_and(minimizer_version=1) INTO roles,n,valid_roles FROM (
   SELECT account_route,account_id,roles,minimizer_version FROM core.history_locator
   WHERE partition_no=0 AND artifact_type='durable-work/v1'
     AND locator=decode('0103','hex')||convert_to(m.custody_id::text,'UTF8')
   ORDER BY account_route,account_id LIMIT 65 FOR SHARE
 ) original_roles;
 IF n NOT BETWEEN 1 AND 64 OR NOT valid_roles OR roles IS DISTINCT FROM m.accounts OR NOT (roles @> jsonb_build_array(jsonb_build_object(
   'accountId',p_binding->'barrier'->>'accountId','accountRoute',(p_binding->'barrier'->>'accountRoute')::integer))) THEN RAISE EXCEPTION 'identity History role scope changed' USING ERRCODE='23514'; END IF;
 SELECT jsonb_build_object('accountId',account_id,'accountRoute',route,'version',version,'at',at::text) INTO b
   FROM access.erasure WHERE route=(p_binding->'barrier'->>'accountRoute')::integer
     AND account_id=(p_binding->'barrier'->>'accountId')::uuid FOR SHARE;
 IF b IS DISTINCT FROM p_binding->'barrier' THEN
   RAISE EXCEPTION 'identity History barrier changed' USING ERRCODE='23514'; END IF;
 SELECT semantic.lock_identity_source_history_handoff(p_authority->'reference',p_authority) INTO a;
 IF a IS NULL OR a IS DISTINCT FROM p_authority THEN
   RAISE EXCEPTION 'identity History Source authority changed' USING ERRCODE='23514'; END IF;
 IF p_phase='closure' AND (m.sdk_readiness IS NULL OR
      p_writer->>'restoreGeneration' IS DISTINCT FROM m.sdk_readiness->'writer'->>'restoreGeneration') THEN
   RAISE EXCEPTION 'identity History original SDK restore generation changed' USING ERRCODE='23514'; END IF;
 IF (p_phase='readiness' AND (p_writer->>'generation' IS DISTINCT FROM '1' OR
       p_writer->>'closureID' IS NOT NULL OR p_writer->>'closedAt' IS NOT NULL)) OR
    (p_phase='closure' AND (p_writer->>'generation' IS DISTINCT FROM '2' OR
       p_writer->>'closureID' IS NULL OR p_writer->>'closedAt' IS NULL)) THEN
   RAISE EXCEPTION 'identity History writer phase changed' USING ERRCODE='23514'; END IF;
 SELECT * INTO STRICT w FROM dbos.check_workflow_writer_state(m.workflow_id,
   (p_writer->>'restoreGeneration')::uuid,(p_writer->>'generation')::bigint,
   (p_writer->>'closureID')::uuid,(p_writer->>'closedAt')::bigint);
END; $$;


--
-- Name: check_agent_identity_history_absence(uuid); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.check_agent_identity_history_absence(p_custody uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE id text;
BEGIN
 SELECT workflow_id INTO STRICT id FROM core.agent_identity_work WHERE custody_id=p_custody FOR SHARE;
 IF EXISTS(SELECT 1 FROM dbos.workflow_status WHERE workflow_uuid=id LIMIT 1) OR
    EXISTS(SELECT 1 FROM dbos.workflow_input WHERE workflow_uuid=id LIMIT 1) OR
    EXISTS(SELECT 1 FROM dbos.workflow_output WHERE workflow_uuid=id LIMIT 1) OR
    EXISTS(SELECT 1 FROM dbos.operation_outputs WHERE workflow_uuid=id LIMIT 1) OR
    EXISTS(SELECT 1 FROM dbos.workflow_events WHERE workflow_uuid=id LIMIT 1) OR
    EXISTS(SELECT 1 FROM dbos.workflow_events_history WHERE workflow_uuid=id LIMIT 1) OR
    EXISTS(SELECT 1 FROM dbos.notifications WHERE destination_uuid=id LIMIT 1) OR
    EXISTS(SELECT 1 FROM dbos.streams WHERE workflow_uuid=id LIMIT 1) THEN
   RAISE EXCEPTION 'identity History physical copy remains' USING ERRCODE='23514'; END IF;
END; $$;


--
-- Name: clear_partition_coverage(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.clear_partition_coverage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  DELETE FROM core.partition_coverage_node;
  UPDATE core.partition_coverage SET generation=gen_random_uuid(),ready=false WHERE singleton;
  RETURN NULL;
END; $$;


--
-- Name: consume_trash(integer, uuid, text, text, uuid, timestamp with time zone); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.consume_trash(p_route integer, p_owner uuid, p_kind text, p_resource text, p_episode uuid, p_at timestamp with time zone) RETURNS boolean
    LANGUAGE sql
    AS $$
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


--
-- Name: enable_subject_retention_v1(); Type: FUNCTION; Schema: core; Owner: -
--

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


--
-- Name: fence_subject_retention_placement(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.fence_subject_retention_placement() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE core.subject_retention_domain SET fenced=true
    WHERE singleton AND registration_generation IS NOT NULL AND NOT fenced;
  RETURN NEW;
END $$;


--
-- Name: guard_agent_identity_history_receiving(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.guard_agent_identity_history_receiving() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
DECLARE id uuid; m core.agent_identity_work; w core.history_work; role_hash bytea;
BEGIN
 IF NEW.artifact_type<>'durable-work/v1' OR NEW.partition_no<>0 OR substring(NEW.locator from 1 for 2)<>decode('0103','hex') OR
    convert_from(substring(NEW.locator from 3),'UTF8') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN RETURN NEW; END IF;
 id:=convert_from(substring(NEW.locator from 3),'UTF8')::uuid;
 SELECT * INTO m FROM core.agent_identity_work WHERE custody_id=id FOR SHARE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='history_locator' AND NEW.state<>'minimized' THEN RETURN NEW; END IF;
 PERFORM core.check_agent_identity_history(id,m.sdk_readiness->'binding',m.history_authority,m.sdk_closure,'closure');
 PERFORM core.check_agent_identity_history_absence(id);
 SELECT * INTO STRICT w FROM core.history_work WHERE partition_no=0 AND work_id=id FOR SHARE;
 IF w.state<>'retired' OR NOT w.owner_ready OR NOT w.absence_verified OR w.request IS NOT NULL OR w.scope IS NOT NULL OR
    NEW.account_id::text IS DISTINCT FROM m.sdk_readiness->'binding'->'barrier'->>'accountId' OR
    NEW.account_route::text IS DISTINCT FROM m.sdk_readiness->'binding'->'barrier'->>'accountRoute' THEN
   RAISE EXCEPTION 'identity History receiving copy is not closed' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='history_receiving_proof' THEN
   SELECT sha256(convert_to(replace(json_agg(json_build_array(account_route,account_id,roles)
      ORDER BY account_route,account_id)::text,' ',''),'UTF8')) INTO role_hash FROM (
     SELECT account_route,account_id,roles FROM core.history_locator WHERE partition_no=0
       AND artifact_type='durable-work/v1' AND locator=NEW.locator ORDER BY account_route,account_id LIMIT 65 FOR SHARE
   ) original_roles;
   IF NEW.role_digest IS DISTINCT FROM role_hash THEN
     RAISE EXCEPTION 'identity History receiving role digest changed' USING ERRCODE='23514'; END IF;
   IF NEW.partition_epoch<>m.receiver_epoch OR NEW.barrier_version::text IS DISTINCT FROM m.sdk_readiness->'binding'->'barrier'->>'version' OR
      NEW.barrier_at IS DISTINCT FROM m.sdk_readiness->'binding'->'barrier'->>'at' OR NOT EXISTS (
       SELECT 1 FROM core.history_locator WHERE partition_no=0 AND account_route=NEW.account_route AND account_id=NEW.account_id
         AND artifact_type=NEW.artifact_type AND locator=NEW.locator AND state='minimized' AND proof_barrier=NEW.account_id FOR SHARE
      ) THEN RAISE EXCEPTION 'identity History receiving barrier changed' USING ERRCODE='23514'; END IF;
 ELSIF NEW.proof_barrier IS DISTINCT FROM NEW.account_id THEN
   RAISE EXCEPTION 'identity History locator barrier changed' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $_$;


--
-- Name: guard_agent_identity_sdk_retirement(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.guard_agent_identity_sdk_retirement() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE m core.agent_identity_work;
BEGIN
 IF TG_OP='DELETE' THEN
   IF OLD.owner='access.agent-identity' THEN RAISE EXCEPTION 'native identity SDK retirement custody is permanent' USING ERRCODE='23514'; END IF;
   RETURN OLD;
 END IF;
 IF TG_OP='UPDATE' AND OLD.owner='access.agent-identity' AND
    (NEW.owner,NEW.work_id,NEW.partition_no,NEW.request_digest,NEW.source_partition,NEW.source_transaction) IS DISTINCT FROM
    (OLD.owner,OLD.work_id,OLD.partition_no,OLD.request_digest,OLD.source_partition,OLD.source_transaction) THEN
   RAISE EXCEPTION 'native identity SDK retirement binding is immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND OLD.owner='access.agent-identity' AND
    ((NEW.request IS DISTINCT FROM OLD.request AND NEW.request IS NOT NULL) OR
     (NEW.scope IS DISTINCT FROM OLD.scope AND NEW.scope IS NOT NULL)) THEN
   RAISE EXCEPTION 'native identity History payload is immutable until guarded clearing' USING ERRCODE='23514'; END IF;
 IF NEW.owner='access.agent-identity' AND (NEW.owner_ready OR NEW.absence_verified OR NEW.state<>'pending' OR NEW.retired_at IS NOT NULL OR
    (TG_OP='UPDATE' AND (NEW.request IS DISTINCT FROM OLD.request OR NEW.scope IS DISTINCT FROM OLD.scope))) THEN
   SELECT * INTO STRICT m FROM core.agent_identity_work WHERE custody_id=NEW.work_id::uuid FOR SHARE;
   IF m.sdk_readiness IS NULL OR NOT NEW.owner_ready THEN
     RAISE EXCEPTION 'identity SDK retirement requires durable source transfer' USING ERRCODE='23514'; END IF;
   PERFORM core.check_agent_identity_history(m.custody_id,m.sdk_readiness->'binding',m.history_authority,
     CASE WHEN m.sdk_closure IS NULL THEN m.sdk_readiness->'writer' ELSE m.sdk_closure END,
     CASE WHEN m.sdk_closure IS NULL THEN 'readiness' ELSE 'closure' END);
   IF (NEW.state='retired' OR NEW.absence_verified OR NEW.request IS NULL OR NEW.scope IS NULL) AND m.sdk_closure IS NULL THEN
     RAISE EXCEPTION 'identity History permanent SDK closure missing' USING ERRCODE='23514'; END IF;
   IF NEW.absence_verified THEN PERFORM core.check_agent_identity_history_absence(m.custody_id); END IF;
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: guard_agent_identity_work(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.guard_agent_identity_work() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.history_authority IS NOT NULL OR NEW.sdk_readiness IS NOT NULL OR NEW.sdk_closure IS NOT NULL OR NEW.sdk_retirement_receipt IS NOT NULL THEN
     RAISE EXCEPTION 'identity History readiness requires original association' USING ERRCODE='23514'; END IF;
   RETURN NEW;
 END IF;
 IF TG_OP='DELETE' OR TG_TABLE_NAME='agent_identity_work_source' THEN
   RAISE EXCEPTION 'native identity SDK custody is permanent' USING ERRCODE='23514'; END IF;
 IF (to_jsonb(NEW)-ARRAY['source','creation_captured','request_digest','history_authority','sdk_readiness','sdk_closure','sdk_retirement_receipt']) IS DISTINCT FROM
    (to_jsonb(OLD)-ARRAY['source','creation_captured','request_digest','history_authority','sdk_readiness','sdk_closure','sdk_retirement_receipt']) OR
    (OLD.source IS NOT NULL AND NEW.source IS DISTINCT FROM OLD.source) OR
    (OLD.request_digest IS NOT NULL AND NEW.request_digest IS DISTINCT FROM OLD.request_digest) OR
    (OLD.creation_captured AND NOT NEW.creation_captured) OR
    (OLD.history_authority IS NOT NULL AND NEW.history_authority IS DISTINCT FROM OLD.history_authority) OR
    (OLD.sdk_readiness IS NOT NULL AND NEW.sdk_readiness IS DISTINCT FROM OLD.sdk_readiness) OR
    (OLD.sdk_closure IS NOT NULL AND NEW.sdk_closure IS DISTINCT FROM OLD.sdk_closure) OR
    (OLD.sdk_retirement_receipt IS NOT NULL AND NEW.sdk_retirement_receipt IS DISTINCT FROM OLD.sdk_retirement_receipt) THEN
   RAISE EXCEPTION 'native identity SDK custody is immutable' USING ERRCODE='23514'; END IF;
 IF NEW.sdk_readiness IS DISTINCT FROM OLD.sdk_readiness THEN
   PERFORM core.check_agent_identity_history(NEW.custody_id,NEW.sdk_readiness->'binding',NEW.history_authority,
     NEW.sdk_readiness->'writer','readiness');
 END IF;
 IF NEW.sdk_retirement_receipt IS DISTINCT FROM OLD.sdk_retirement_receipt THEN
   -- Captured SDK evidence only. This does not authorize source discharge or history_work retirement.
   IF NOT NEW.creation_captured OR NEW.source IS NULL OR NEW.request_digest IS NULL OR
      NEW.sdk_retirement_receipt->>'sourceGeneration' IS DISTINCT FROM NEW.receiver_generation::text OR
      NEW.sdk_retirement_receipt->'binding'->>'kind' IS DISTINCT FROM 'access.agent-identity.sdk-retirement/v1' OR
      NEW.sdk_retirement_receipt->'binding'->>'custodyId' IS DISTINCT FROM NEW.custody_id::text OR
      NEW.sdk_retirement_receipt->'binding'->>'workflowId' IS DISTINCT FROM NEW.workflow_id OR
      NEW.sdk_retirement_receipt->'binding'->>'requestDigest' IS DISTINCT FROM encode(NEW.request_digest,'hex') OR
      NEW.sdk_retirement_receipt->'binding'->'source' IS DISTINCT FROM NEW.source OR
      NEW.sdk_retirement_receipt->'binding'->'receiver' IS DISTINCT FROM
        jsonb_build_object('partition',0,'epoch',NEW.receiver_epoch,'generation',NEW.receiver_generation::text,'writerVersion',1) OR
      NEW.sdk_retirement_receipt->'fence'->>'workflowID' IS DISTINCT FROM NEW.workflow_id OR
      NEW.sdk_retirement_receipt->'fence'->>'generation' IS DISTINCT FROM '2' OR
      NOT EXISTS(SELECT 1 FROM core.partition p,core.history_family_domain d
        WHERE p.partition_no=0 AND p.write_state='active' AND p.epoch=NEW.receiver_epoch
          AND d.singleton AND d.generation=NEW.receiver_generation) THEN
     RAISE EXCEPTION 'identity SDK receipt requires current original receiving binding' USING ERRCODE='23514';
   END IF;
 END IF;
 IF NEW.sdk_closure IS DISTINCT FROM OLD.sdk_closure THEN
   IF NEW.sdk_readiness IS NULL OR NEW.sdk_retirement_receipt->'binding' IS DISTINCT FROM NEW.sdk_readiness->'binding' OR
      NEW.sdk_retirement_receipt->>'sourceGeneration' IS DISTINCT FROM NEW.receiver_generation::text OR
      NEW.sdk_retirement_receipt->'fence' IS DISTINCT FROM NEW.sdk_closure-'restoreGeneration' THEN
     RAISE EXCEPTION 'identity History exact SDK closure changed' USING ERRCODE='23514'; END IF;
   PERFORM core.check_agent_identity_history(NEW.custody_id,NEW.sdk_readiness->'binding',NEW.history_authority,
     NEW.sdk_closure,'closure');
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: guard_identity_history_allocation(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.guard_identity_history_allocation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE original core.identity_history_original;
BEGIN
 IF TG_OP='DELETE' THEN
   RAISE EXCEPTION 'Original partitions cannot be discarded' USING ERRCODE='23514';
 END IF;
 IF TG_OP='INSERT' THEN
   SELECT * INTO original FROM core.identity_history_original WHERE original_id=NEW.original_id FOR SHARE;
   IF NOT FOUND OR original.allowance IS DISTINCT FROM NEW.parent_work OR
      original.spent IS DISTINCT FROM NEW.parent_work OR NOT original.dispatched THEN
     RAISE EXCEPTION 'Original partitions require committed prepaid admission' USING ERRCODE='23514';
   END IF;
 ELSE
   IF (to_jsonb(NEW)-ARRAY['local_entered','child_entered','child_ended','next_binding']) IS DISTINCT FROM
      (to_jsonb(OLD)-ARRAY['local_entered','child_entered','child_ended','next_binding']) OR
      (OLD.local_entered AND NOT NEW.local_entered) OR
      (OLD.child_entered AND NOT NEW.child_entered) OR
      (OLD.child_ended AND NOT NEW.child_ended) OR
      (OLD.next_binding IS NOT NULL AND NEW.next_binding IS DISTINCT FROM OLD.next_binding) THEN
     RAISE EXCEPTION 'Original partitions cannot refill or reopen' USING ERRCODE='23514';
   END IF;
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: guard_identity_original_control(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.guard_identity_original_control() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE i integer; mutable text[];
BEGIN
 IF TG_OP='DELETE' THEN
   RAISE EXCEPTION 'Original admission retains unresolved custody' USING ERRCODE='23514';
 END IF;
 mutable:=CASE WHEN TG_TABLE_NAME='identity_history_original'
   THEN ARRAY['spent','dispatched','advanced'] ELSE ARRAY['spent'] END;
 IF (to_jsonb(NEW)-mutable) IS DISTINCT FROM (to_jsonb(OLD)-mutable) THEN
   RAISE EXCEPTION 'Original admission identity and ceiling are immutable' USING ERRCODE='23514';
 END IF;
 FOR i IN 1..8 LOOP
   IF NEW.spent[i]<OLD.spent[i] THEN
     RAISE EXCEPTION 'Original admission cannot refund consumed work' USING ERRCODE='23514';
   END IF;
 END LOOP;
 IF TG_TABLE_NAME='identity_history_original' THEN
   IF (OLD.dispatched AND NOT NEW.dispatched) OR (OLD.advanced AND NOT NEW.advanced) THEN
     RAISE EXCEPTION 'Original admission cannot reopen' USING ERRCODE='23514';
   END IF;
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: guard_subject_retention_v1(); Type: FUNCTION; Schema: core; Owner: -
--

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


--
-- Name: history_anonymous_report(integer, integer, bigint); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_anonymous_report(home integer, source_epoch integer, source_position bigint) RETURNS boolean
    LANGUAGE sql
    AS $$
  SELECT EXISTS (
    SELECT FROM editorial.write_basis b
    JOIN core.receipt r USING(partition_no,transaction_id,epoch,position)
    JOIN core.outbox o USING(partition_no,epoch,position)
    WHERE b.partition_no=home AND b.position=source_position AND b.epoch=source_epoch
      AND b.principal_kind='anonymous' AND b.client_id IS NULL AND b.requested_by IS NULL
      AND r.principal_kind=b.principal_kind AND r.principal_id=b.principal_id
      AND r.command_kind='content.report.create' AND r.history_kind_id=2108 AND r.history_roles=0
      AND r.response=jsonb_build_object('reportId',o.subject)
      AND o.event_seq=0 AND o.event_count=1 AND o.type='com.rezics.content.report.created.v1'
      AND o.history_roles=0 AND o.subject=o.data->>'reportId'
      AND o.data->>'targetKind' IN ('board','thread','post','realm','subject','manuscript')
      AND o.data-ARRAY['reportId','targetId','targetKind','revisionId']='{}'::jsonb
      AND b.xmin=pg_current_xact_id()::xid AND b.xmin=r.xmin AND b.xmin=o.xmin
  );
$$;


--
-- Name: history_auth_changed(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_auth_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NEW.phase='copies-erased' THEN PERFORM core.history_wake_account(NEW.route,NEW.account_id); END IF;
 RETURN NEW;
END; $$;


--
-- Name: history_consumer_changed(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_consumer_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
DECLARE r record;
BEGIN
  -- The transition includes only inserted receipts, never a conflicting
  -- replay. The independent BEFORE identity enrollment still sees each row.
  IF NOT EXISTS (SELECT FROM added) OR NOT EXISTS (SELECT FROM access.erasure) THEN RETURN NULL; END IF;
  -- Replan the exact lookups at current directory density. A plan cached
  -- while the locator table was empty can keep scanning the growing heap.
  FOR r IN EXECUTE $roles$
    WITH events AS (
      SELECT partition_no,position,event_seq,count(*) AS changes
        FROM added GROUP BY partition_no,position,event_seq
    )
    SELECT l.account_route,l.account_id,sum(e.changes)::bigint AS changes
      FROM events e CROSS JOIN LATERAL (
        SELECT account_route,account_id FROM core.history_locator
         WHERE partition_no=e.partition_no AND artifact_type='outbox-event/v1'
           AND locator=decode('0102','hex')||int2send(e.partition_no::smallint)||
                       int8send(e.position)||int2send(e.event_seq::smallint)
         ORDER BY account_route,account_id LIMIT 65
      ) l
     GROUP BY l.account_route,l.account_id ORDER BY l.account_route,l.account_id
  $roles$ LOOP
    PERFORM core.history_family_touch(r.account_route,r.account_id,r.changes);
  END LOOP;
  RETURN NULL;
END;
$_$;


--
-- Name: history_family_admit(text, integer, uuid); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_family_admit(p_family text, p_route integer, p_account uuid) RETURNS void
    LANGUAGE sql
    AS $$
 INSERT INTO core.history_family_fence(account_route,account_id) VALUES(p_route,p_account) ON CONFLICT DO NOTHING;
 INSERT INTO core.history_family_coverage(family,account_route,account_id,barrier_version,barrier_at,
   definition_digest,domain_generation,fence_revision)
 SELECT p_family,e.route,e.account_id,e.version,e.at::text,d.digest,g.generation,f.revision
 FROM access.erasure e,core.history_family_definition d,core.history_family_domain g,core.history_family_fence f
 WHERE e.route=p_route AND e.account_id=p_account AND d.family=p_family AND g.singleton
  AND f.account_route=e.route AND f.account_id=e.account_id ON CONFLICT DO NOTHING;
$$;


--
-- Name: history_family_consumer_changed(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_family_consumer_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
DECLARE p integer; k bytea; routes integer[]; accounts uuid[];
BEGIN
  -- Family invalidation requires an erasure. So does a preference job by
  -- its immediate barrier FK and barrier_id=account_id constraint.
  IF NOT EXISTS (SELECT FROM access.erasure) THEN RETURN NULL; END IF;
  IF TG_OP='DELETE' THEN
    p:=OLD.partition_no;
    k:=decode('0102','hex')||int2send(p::smallint)||int8send(OLD.position)||int2send(OLD.event_seq::smallint);
  ELSE
    p:=NEW.partition_no;
    k:=decode('0102','hex')||int2send(p::smallint)||int8send(NEW.position)||int2send(NEW.event_seq::smallint);
  END IF;
  -- Pair OLD and NEW on the real row even when an address changes. Keep
  -- the original wake-before-fence order and each owner's independent cap.
  -- Bind the address as a one-row input. The first few locator keys
  -- can still have high estimated frequencies after unrelated growth.
  EXECUTE $roles$
    WITH events AS MATERIALIZED (SELECT $1::integer AS p,$2::bytea AS k)
    SELECT array_agg(account_route ORDER BY account_route,account_id),
           array_agg(account_id ORDER BY account_route,account_id)
      FROM events e CROSS JOIN LATERAL (
        SELECT account_route,account_id FROM core.history_locator
         WHERE partition_no=e.p AND artifact_type='outbox-event/v1' AND locator=e.k
         ORDER BY account_route,account_id LIMIT 65
      ) l
  $roles$ INTO routes,accounts USING p,k;
  IF accounts IS NULL THEN RETURN NULL; END IF;
  IF TG_OP='UPDATE' AND OLD.state IS DISTINCT FROM NEW.state THEN
    FOR i IN 1..least(64,cardinality(accounts)) LOOP
      PERFORM core.history_wake_account(routes[i],accounts[i]);
    END LOOP;
  END IF;
  FOR i IN 1..cardinality(accounts) LOOP
    PERFORM core.history_family_touch(routes[i],accounts[i]);
  END LOOP;
  RETURN NULL;
END;
$_$;


--
-- Name: history_family_domain_changed(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_family_domain_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_LEVEL='ROW' AND TG_OP='UPDATE' THEN
  IF OLD IS NOT DISTINCT FROM NEW THEN RETURN NULL; END IF;
 END IF;
 UPDATE core.history_family_domain SET generation=generation+1 WHERE singleton;
 RETURN NULL;
END; $$;


--
-- Name: history_family_job_admitted(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_family_job_admitted() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE d record;
BEGIN
 FOR d IN SELECT family FROM core.history_family_definition ORDER BY family LIMIT 9
 LOOP PERFORM core.history_family_admit(d.family,NEW.account_route,NEW.account_id); END LOOP;
 RETURN NULL;
END; $$;


--
-- Name: history_family_physical_changed(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_family_physical_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE k jsonb; t text; r record;
BEGIN
 IF TG_TABLE_NAME='receipt' THEN
  t:='command-receipt/v1'; k:=jsonb_build_array(OLD.principal_kind,OLD.principal_id,OLD.command_kind,OLD.idempotency_key);
 ELSIF TG_TABLE_NAME='outbox' THEN
  t:='outbox-event/v1'; k:=jsonb_build_array(OLD.position::text,OLD.event_seq);
 ELSE
  t:='durable-work/v1'; k:=jsonb_build_array(OLD.work_id);
 END IF;
 FOR r IN SELECT l.account_route,l.account_id FROM core.history_family_watch w
   JOIN core.history_locator l USING(partition_no,artifact_type,locator)
   WHERE w.partition_no=OLD.partition_no AND w.artifact_type=t AND w.source_key=k
   ORDER BY l.account_route,l.account_id LIMIT 65
 LOOP PERFORM core.history_family_touch(r.account_route,r.account_id); END LOOP;
 RETURN NULL;
END; $$;


--
-- Name: history_family_preserve_locator(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_family_preserve_locator() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE sealed boolean;
BEGIN
 SELECT phase<>'open' INTO sealed FROM core.history_seal WHERE partition_no=OLD.partition_no
  AND account_route=OLD.account_route AND account_id=OLD.account_id FOR SHARE;
 IF TG_OP='DELETE' THEN
  IF sealed OR OLD.state='minimized' THEN
   RAISE EXCEPTION 'sealed history role is irreversible' USING ERRCODE='23514';
  END IF;
  RETURN OLD;
 END IF;
 IF (sealed AND (OLD.partition_no,OLD.account_route,OLD.account_id,OLD.artifact_type,OLD.locator,OLD.roles,OLD.minimizer_version)
   IS DISTINCT FROM (NEW.partition_no,NEW.account_route,NEW.account_id,NEW.artifact_type,NEW.locator,NEW.roles,NEW.minimizer_version))
   OR (OLD.state='minimized' AND (NEW.state<>'minimized' OR NEW.proof_barrier IS DISTINCT FROM OLD.proof_barrier))
 THEN RAISE EXCEPTION 'sealed history role is irreversible' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;


--
-- Name: history_family_scope_changed(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_family_scope_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD IS NOT DISTINCT FROM NEW THEN RETURN NULL; END IF;
 IF TG_OP<>'INSERT' THEN PERFORM core.history_family_touch(OLD.account_route,OLD.account_id); END IF;
 IF TG_OP='INSERT' OR (TG_OP='UPDATE' AND (NEW.account_route,NEW.account_id) IS DISTINCT FROM (OLD.account_route,OLD.account_id)) THEN
  PERFORM core.history_family_touch(NEW.account_route,NEW.account_id);
 END IF;
 IF TG_TABLE_NAME IN ('history_locator','history_receiving_proof') THEN
  IF TG_OP<>'INSERT' THEN
   PERFORM core.history_family_touch_artifact(OLD.partition_no,OLD.artifact_type,OLD.locator);
  END IF;
  IF TG_OP<>'DELETE' THEN
   PERFORM core.history_family_touch_artifact(NEW.partition_no,NEW.artifact_type,NEW.locator);
  END IF;
 END IF;
 RETURN NULL;
END; $$;


--
-- Name: history_family_touch(integer, uuid, bigint); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_family_touch(p_route integer, p_account uuid, p_changes bigint DEFAULT 1) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF p_changes IS NULL OR p_changes < 1 THEN
    RAISE EXCEPTION 'History requires a positive invalidation count' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT FROM access.erasure WHERE route=p_route AND account_id=p_account) THEN
    INSERT INTO core.history_family_fence(account_route,account_id,revision) VALUES(p_route,p_account,p_changes)
      ON CONFLICT(account_route,account_id) DO UPDATE SET revision=core.history_family_fence.revision+p_changes;
    UPDATE core.history_family_coverage SET phase='scan',gap=NULL,proof_id=NULL,next_run=now()
      WHERE account_route=p_route AND account_id=p_account;
  END IF;
END;
$$;


--
-- Name: history_family_touch_artifact(integer, text, bytea); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_family_touch_artifact(p_partition integer, p_type text, p_locator bytea) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE r record; n integer:=0;
BEGIN
 FOR r IN SELECT account_route,account_id FROM core.history_locator
  WHERE partition_no=p_partition AND artifact_type=p_type AND locator=p_locator
  ORDER BY account_route,account_id LIMIT 65
 LOOP
  n:=n+1;
  IF n>64 THEN RAISE EXCEPTION 'history role union exceeds native bound' USING ERRCODE='23514'; END IF;
  PERFORM core.history_family_touch(r.account_route,r.account_id);
 END LOOP;
END; $$;


--
-- Name: history_family_validate_enrollment(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_family_validate_enrollment() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE e record; s record; d record; h record;
BEGIN
 SELECT version,at::text INTO STRICT e FROM access.erasure
  WHERE route=NEW.account_route AND account_id=NEW.account_id FOR SHARE;
 SELECT phase,barrier_id INTO STRICT s FROM core.history_seal WHERE partition_no=NEW.partition_no
  AND account_route=NEW.account_route AND account_id=NEW.account_id FOR SHARE;
 SELECT digest,sources INTO STRICT d FROM core.history_family_definition WHERE family=NEW.family FOR SHARE;
 SELECT epoch,write_state INTO STRICT h FROM core.partition WHERE partition_no=NEW.partition_no FOR SHARE;
 IF h.epoch<>NEW.partition_epoch OR h.write_state<>'active' OR e.version<>NEW.barrier_version OR e.at<>NEW.barrier_at OR s.phase='open' OR s.barrier_id<>NEW.account_id
   OR d.digest<>NEW.definition_digest OR NOT EXISTS(
     SELECT 1 FROM jsonb_to_recordset(d.sources) AS p("artifactType" text,producer text,version integer)
     WHERE p."artifactType"=NEW.artifact_type AND p.producer=NEW.producer AND p.version=NEW.producer_version)
 THEN RAISE EXCEPTION 'history family enrollment does not match native source' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;


--
-- Name: history_fixed_setup(integer, integer, bigint, uuid, uuid, text); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_fixed_setup(home integer, source_epoch integer, source_position bigint, source_actor uuid, source_transaction uuid, receipt_key text) RETURNS boolean
    LANGUAGE plpgsql
    AS $_$
DECLARE
  global_id CONSTANT uuid := '00000000-0000-8000-8000-000000000000';
  setup_client text := 'content-setup';
  setup_actions text[];
BEGIN
  IF home<>0 OR to_regclass('access.standing_parent_installation') IS NULL THEN RETURN false; END IF;
  CASE source_actor
    WHEN '00000000-0000-8000-8000-000000000001'::uuid THEN
      setup_client:='semantic-setup';
      setup_actions:=ARRAY['statement:propose','subject:create'];
    WHEN '00000000-0000-8000-8000-000000000002'::uuid THEN setup_actions:=ARRAY['reaction:set'];
    WHEN '00000000-0000-8000-8000-000000000003'::uuid THEN setup_actions:=ARRAY['report:create'];
    WHEN '00000000-0000-8000-8000-000000000004'::uuid THEN setup_actions:=ARRAY['thread:create'];
    ELSE RETURN false;
  END CASE;
  RETURN EXISTS (
    SELECT FROM editorial.write_basis b
    JOIN core.receipt r USING(partition_no,transaction_id,epoch,position,principal_kind,principal_id)
    JOIN core.outbox o USING(partition_no,epoch,position)
    JOIN access.standing_parent_installation s ON s.route=0 AND s.resource_id=global_id
      AND s.actions=setup_actions AND s.transaction_id=b.transaction_id
    WHERE b.partition_no=0 AND b.position=source_position AND b.epoch=source_epoch
      AND b.transaction_id=source_transaction AND b.principal_kind='account' AND b.principal_id=source_actor
      AND b.client_id=setup_client AND b.requested_by IS NULL
      AND NOT EXISTS (SELECT FROM access.account a WHERE a.route=0 AND a.account_id=source_actor)
      AND r.command_kind='access.standing-parent.setup' AND r.history_kind_id=6249 AND r.history_roles=0
      AND r.idempotency_key ~ '^rk1[.](0|[1-9][0-9]{0,2})[.][a-zA-Z0-9_-]{43}$'
      AND (receipt_key IS NULL OR r.idempotency_key=receipt_key)
      AND r.payload_state='present' AND r.response=jsonb_build_object('resource',
        jsonb_build_object('route',0,'id',global_id),'actions',setup_actions)
      AND o.event_seq=0 AND o.event_count=1 AND o.type='com.rezics.access.standing-parent.installed.v1'
      AND o.history_roles=0 AND o.subject=global_id::text AND o.payload_state='present' AND o.data=r.response
      AND b.xmin=pg_current_xact_id()::xid AND b.xmin=r.xmin AND b.xmin=o.xmin AND b.xmin=s.xmin
      AND NOT EXISTS (
        -- At most two point seeks. The unbounded upper interval, if present,
        -- is last in the grant's nonoverlapping validity order.
        SELECT FROM unnest(setup_actions) AS required(action)
        WHERE NOT EXISTS (
          SELECT FROM (
            SELECT g.transaction_id,g.valid,g.xmin AS written
            FROM access.resource_grant g
            WHERE g.route=0 AND g.resource_id=global_id AND g.subject_kind='active_accounts'
              AND g.subject_id='00000000-0000-0000-0000-000000000000'::uuid
              AND g.subject_role='' AND g.action=required.action
            ORDER BY g.valid DESC LIMIT 1
          ) newest
          WHERE newest.transaction_id=source_transaction AND newest.written=b.xmin
            AND upper_inf(newest.valid) AND lower_inc(newest.valid) AND NOT lower_inf(newest.valid)
        )
      )
  );
END;
$_$;


--
-- Name: history_guard_locator(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_guard_locator() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE guard_phase text;
BEGIN
  INSERT INTO core.history_seal AS seal (partition_no, account_route, account_id)
    VALUES (NEW.partition_no, NEW.account_route, NEW.account_id)
    ON CONFLICT (partition_no, account_route, account_id) DO SELECT FOR SHARE
    RETURNING seal.phase INTO STRICT guard_phase;
  IF guard_phase <> 'open' THEN
    RAISE EXCEPTION 'history account partition is sealed' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: history_payload_irreversible(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_payload_irreversible() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_TABLE_NAME='receipt' THEN
   IF OLD.payload_state='minimized' AND (NEW.payload_state<>'minimized' OR NEW.response<>'null'::jsonb) THEN
     RAISE EXCEPTION 'minimized history payload is sealed' USING ERRCODE='23514';
   END IF;
 ELSE
   IF OLD.payload_state='minimized' AND
     (NEW.payload_state<>'minimized' OR NEW.data<>'{}'::jsonb OR NEW.subject IS NOT NULL) THEN
     RAISE EXCEPTION 'minimized history payload is sealed' USING ERRCODE='23514';
   END IF;
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: history_preserve_seal(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_preserve_seal() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.phase <> 'open' THEN
      RAISE EXCEPTION 'history seal is irreversible' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF (NEW.partition_no, NEW.account_route, NEW.account_id) IS DISTINCT FROM
     (OLD.partition_no, OLD.account_route, OLD.account_id) OR
     (OLD.phase <> 'open' AND (NEW.barrier_id IS DISTINCT FROM OLD.barrier_id OR NEW.phase = 'open')) OR
     (OLD.phase = 'complete' AND NEW.phase <> 'complete') THEN
    RAISE EXCEPTION 'history seal is irreversible' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: history_receiving_proof_immutable(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_receiving_proof_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 RAISE EXCEPTION 'history receiving proof is immutable' USING ERRCODE='23514';
END; $$;


--
-- Name: history_require_writer(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_require_writer() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
DECLARE source bytea; kind text; writer text; actual integer; variant_name text;
  numeric_kind bigint:=0; attribution record; bound boolean;
BEGIN
  IF TG_TABLE_NAME='outbox' THEN
    kind:='outbox-event/v1';
    writer:=NEW.type;
    IF NEW.history_roles=0 THEN
      SELECT principal_kind,principal_id,client_id,requested_by,transaction_id INTO attribution
        FROM editorial.write_basis WHERE partition_no=NEW.partition_no AND position=NEW.position;
      IF writer='com.rezics.access.standing-parent.installed.v1' THEN
        IF FOUND AND NEW.event_seq=0 AND NEW.event_count=1 AND core.history_fixed_setup(
          NEW.partition_no,NEW.epoch,NEW.position,attribution.principal_id,attribution.transaction_id,NULL
        ) THEN variant_name:='technical'; END IF;
      ELSIF NOT FOUND THEN
        -- The subject here is the originating event UUID. Bind it to the
        -- native cursor mutation, even on a gate completed during admission.
        IF writer IN ('com.rezics.content.review-discovery.opened.v1',
                      'com.rezics.content.review-discovery.progress.v1') THEN
          IF to_regclass('content.review_discovery_work') IS NOT NULL
             AND NEW.subject=NEW.data->>'id' AND NEW.subject ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' THEN
            EXECUTE $review$
              SELECT EXISTS (SELECT FROM content.review_discovery_work w
                WHERE w.route=$1*16 AND w.id=$2::uuid AND w.origin->>'id'=$2
                  AND w.origin->>'partition'=$1::text AND w.xmin=pg_current_xact_id()::xid
                  AND CASE WHEN $4 THEN w.version=1 AND NOT w.complete
                            AND $3=jsonb_build_object('route',w.route,'id',w.id)
                      ELSE w.version>1 AND $3=jsonb_build_object('route',w.route,'id',w.id,
                           'version',w.version::text,'complete',w.complete) END)
            $review$ INTO bound USING NEW.partition_no,NEW.subject,NEW.data,
              writer='com.rezics.content.review-discovery.opened.v1';
            IF bound THEN variant_name:='technical'; END IF;
          END IF;
        ELSIF writer='com.rezics.content.review-discovery.changed.v1' THEN
          IF to_regclass('content.review_discovery_change') IS NOT NULL AND NEW.subject IS NULL
             AND jsonb_typeof(NEW.data->'ids')='array' THEN
            -- Match at most one 100-thread page at the exact committed frontier.
            EXECUTE $review$
              SELECT EXISTS (SELECT FROM content.review_discovery_frontier f
                WHERE f.route=$1*16 AND f.xmin=pg_current_xact_id()::xid
                  AND jsonb_array_length($2->'ids') BETWEEN 1 AND 100
                  AND $2=jsonb_build_object('partition',$1,'through',f.position::text,'origin',$2->'origin',
                    'ids',(SELECT jsonb_agg(c.thread_id ORDER BY c.position)
                           FROM content.review_discovery_change c WHERE c.partition_no=$1
                             AND c.position BETWEEN f.position-LEAST(100,jsonb_array_length($2->'ids'))+1 AND f.position
                             AND c.origin=$2->'origin' AND c.xmin=pg_current_xact_id()::xid)))
            $review$ INTO bound USING NEW.partition_no,NEW.data;
            IF bound THEN variant_name:='technical'; END IF;
          END IF;
        ELSIF writer='com.rezics.content.report.resolved.v1' THEN
          -- Automatic resolutions without a personal decision have an exact
          -- native source. A human resolver requires an associated event.
          IF to_regclass('content.report') IS NOT NULL
             AND NEW.subject ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
             AND NEW.data=jsonb_build_object('reportId',NEW.subject) THEN
            EXECUTE $resolution$
              SELECT EXISTS (SELECT FROM content.report r
                WHERE r.route=get_byte(uuid_send($2::uuid),10)*256+get_byte(uuid_send($2::uuid),11)
                  AND r.route/16=$1 AND r.report_id=$2::uuid AND r.xmin=pg_current_xact_id()::xid
                  AND r.outcome='actioned' AND r.resolved_by IS NULL AND NOT r.resolver_erased)
            $resolution$ INTO bound USING NEW.partition_no,NEW.subject;
            IF bound THEN variant_name:='technical'; END IF;
          END IF;
        ELSIF (CASE
          WHEN writer IN ('com.rezics.rating.public_figure.changed.v1','com.rezics.rating.realm_rank.changed.v1',
                          'com.rezics.library.subject.listed.v1') THEN NEW.subject=NEW.data->>'subjectId'
          WHEN writer='com.rezics.content.post.erased.v1' THEN
            NEW.subject=NEW.data->>'postId' AND NEW.data->'accountErasure'='true'::jsonb
          WHEN writer='com.rezics.content.moderation.erasure.v1' THEN
            NEW.subject IS NULL AND NEW.data->'postIds'='[]'::jsonb AND NEW.data->'mediaIds'='[]'::jsonb
          WHEN writer='com.rezics.content.report-target.projected.v1' THEN
            NEW.subject=NEW.data->>'targetId' AND NEW.data->>'targetKind' IN ('board','thread','post','realm','subject','manuscript')
          WHEN writer IN ('com.rezics.content.media.collection-pending.v1','com.rezics.content.media.collected.v1',
                          'com.rezics.content.media.purged.v1') THEN NEW.subject=NEW.data->>'mediaId' AND NEW.data ? 'containerId'
          ELSE NEW.subject IS NULL END) THEN variant_name:='technical';
        END IF;
      ELSIF attribution.principal_kind='anonymous' AND writer='com.rezics.content.report.created.v1'
         AND core.history_anonymous_report(NEW.partition_no,NEW.epoch,NEW.position) THEN
        variant_name:='anonymous-report';
      ELSIF attribution.principal_kind='account' AND attribution.requested_by IS NULL AND NEW.subject IS NULL THEN
        IF attribution.principal_id='00000000-0000-8000-8000-000000000001'
          AND ((attribution.client_id='internal-semantic-context-directory'
             AND writer='com.rezics.semantic.context-directory.changed.v1' AND NEW.data='{}'::jsonb)
           OR (attribution.client_id IN ('internal-semantic-erasure','internal-semantic-erasure-source')
             AND writer IN ('com.rezics.semantic.erasure.checkpoint.v1','com.rezics.semantic.erasure.scheduled.v1'))
           OR (attribution.client_id='internal-semantic-erasure'
             AND writer IN ('com.rezics.semantic.canonical-generation.committed.v1',
                            'com.rezics.semantic.identity-epoch.bootstrap-scheduled.v1')
             AND NEW.data->>'partition'=NEW.partition_no::text)) THEN
          variant_name:='technical';
        ELSIF attribution.client_id='semantic-account-agent' AND NEW.event_count=1
          AND writer='com.rezics.semantic.erasure.checkpoint.v1' AND NEW.data='{}'::jsonb
          AND to_regclass('semantic.erasure_source_commit') IS NOT NULL THEN
          -- This Main-only source independently verifies the terminal role,
          -- original write basis and absence of any command receipt.
          EXECUTE 'SELECT EXISTS (SELECT FROM semantic.erasure_source_commit
             WHERE partition_no=$1 AND transaction_id=$2 AND epoch=$3 AND position=$4 AND agent_event
               AND xmin=pg_current_xact_id()::xid)'
            INTO bound USING NEW.partition_no,attribution.transaction_id,NEW.epoch,NEW.position;
          IF bound THEN variant_name:='technical'; END IF;
        END IF;
      END IF;
    ELSIF NEW.history_roles BETWEEN 1 AND 64 AND NEW.event_seq BETWEEN 0 AND 999 THEN
      source:=decode('0102','hex') || int2send(NEW.partition_no::smallint) || int8send(NEW.position)
              || int2send(NEW.event_seq::smallint);
    END IF;
  ELSE
    kind:='command-receipt/v1';
    writer:=NEW.command_kind;
    numeric_kind:=NEW.history_kind_id;
    IF NEW.history_roles=0 AND NEW.principal_kind='account' AND writer='access.standing-parent.setup'
       AND numeric_kind=6249 AND core.history_fixed_setup(
         NEW.partition_no,NEW.epoch,NEW.position,NEW.principal_id,NEW.transaction_id,NEW.idempotency_key
       ) THEN
      variant_name:='technical';
    ELSIF NEW.history_roles=0 AND NEW.principal_kind='anonymous' AND writer='content.report.create'
       AND numeric_kind=2108 AND core.history_anonymous_report(NEW.partition_no,NEW.epoch,NEW.position) THEN
      variant_name:='anonymous-report';
    ELSIF NEW.history_roles BETWEEN 1 AND 64 AND NEW.history_kind_id BETWEEN 1 AND 4294967295
       AND NEW.idempotency_key ~ '^rk1[.](0|[1-9][0-9]{0,2})[.][a-zA-Z0-9_-]{43}$' THEN
      source:=decode('0101','hex') || int2send(NEW.partition_no::smallint)
       || CASE WHEN NEW.principal_kind='account' THEN decode('01','hex') ELSE decode('00','hex') END
       || uuid_send(NEW.principal_id) || substring(int8send(NEW.history_kind_id) from 5 for 4)
       || int2send(split_part(NEW.idempotency_key,'.',2)::smallint)
       || decode(translate(split_part(NEW.idempotency_key,'.',3),'-_','+/') || '=', 'base64');
    END IF;
  END IF;
  IF source IS NOT NULL THEN
    SELECT count(*) INTO actual FROM (
      SELECT FROM core.history_locator l
        WHERE l.partition_no=NEW.partition_no AND l.artifact_type=kind AND l.locator=source
          AND l.minimizer_version=1 AND l.roles>0 AND l.xmin=pg_current_xact_id()::xid LIMIT 65
    ) AS roles;
    IF actual=NEW.history_roles THEN variant_name:='associated'; END IF;
  END IF;
  IF variant_name IS NOT NULL AND writer ~ '^[a-z][a-zA-Z0-9_.:-]{0,95}$' THEN
    IF NOT EXISTS (SELECT FROM core.history_writer_type WHERE producer=writer AND kind_id=numeric_kind
                    AND variant=variant_name AND observed) THEN
      INSERT INTO core.history_writer_type AS t(producer,kind_id,variant,observed)
        VALUES(writer,numeric_kind,variant_name,true)
        ON CONFLICT(producer,kind_id,variant) DO UPDATE SET observed=true WHERE NOT t.observed;
    END IF;
    RETURN NULL;
  END IF;
  UPDATE core.history_writer_home SET gap=kind||':'||
    CASE WHEN writer ~ '^[a-z][a-zA-Z0-9_.:-]{0,95}$' THEN writer ELSE 'unknown' END||':source-unverified'
  WHERE partition_no=NEW.partition_no AND (gap IS NULL OR gap='historical-writer-origin-unavailable');
  RETURN NULL;
END;
$_$;


--
-- Name: history_retirement_irreversible(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_retirement_irreversible() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF OLD.state='retired' AND (NEW.state<>'retired' OR NEW.request IS NOT NULL OR NEW.scope IS NOT NULL
   OR NEW.request_digest<>OLD.request_digest OR NEW.owner IS DISTINCT FROM OLD.owner
   OR (OLD.absence_verified AND NOT NEW.absence_verified)) THEN
   RAISE EXCEPTION 'retired history work is sealed' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: history_seal_invalidated(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_seal_invalidated() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM core.history_family_touch(OLD.account_route,OLD.account_id);
  ELSIF (NEW.partition_no,NEW.account_route,NEW.account_id) IS DISTINCT FROM
        (OLD.partition_no,OLD.account_route,OLD.account_id) THEN
    PERFORM core.history_family_touch(OLD.account_route,OLD.account_id);
    PERFORM core.history_family_touch(NEW.account_route,NEW.account_id);
  ELSIF OLD.phase<>'open' AND
      (OLD.barrier_id IS DISTINCT FROM NEW.barrier_id OR NEW.phase='open'
        OR (OLD.phase='complete' AND NEW.phase<>'complete')) THEN
    PERFORM core.history_family_touch(OLD.account_route,OLD.account_id);
  END IF;
  RETURN NULL;
END;
$$;


--
-- Name: history_wake_account(integer, uuid); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_wake_account(p_route integer, p_account uuid) RETURNS void
    LANGUAGE sql
    AS $$
 UPDATE core.preference_history_job SET phase='scan',scan_partition=0,scan_type=NULL,scan_locator=NULL,
   verify_partition=0,gap=NULL,next_run=now()
 WHERE account_route=p_route AND account_id=p_account AND phase='pending';
$$;


--
-- Name: history_work_changed(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_work_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r record; k bytea;
BEGIN
 IF (OLD.owner_ready,OLD.absence_verified) IS NOT DISTINCT FROM (NEW.owner_ready,NEW.absence_verified) THEN RETURN NEW; END IF;
 k:=decode('0103','hex') || convert_to(NEW.work_id::text,'UTF8');
 FOR r IN SELECT account_route,account_id FROM core.history_locator
   WHERE partition_no=NEW.partition_no AND artifact_type='durable-work/v1' AND locator=k
   ORDER BY account_route,account_id LIMIT 64
 LOOP PERFORM core.history_wake_account(r.account_route,r.account_id); END LOOP;
 RETURN NEW;
END; $$;


--
-- Name: history_writer_changed(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.history_writer_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    RAISE EXCEPTION 'History writer evidence is permanent' USING ERRCODE='23514';
  END IF;
  IF TG_TABLE_NAME='history_writer_type' THEN
    IF TG_OP='UPDATE' THEN
      IF (OLD.producer,OLD.kind_id,OLD.variant) IS DISTINCT FROM (NEW.producer,NEW.kind_id,NEW.variant)
         OR (OLD.observed AND NOT NEW.observed) THEN
        RAISE EXCEPTION 'History writer observation cannot be replaced' USING ERRCODE='23514';
      END IF;
      IF (OLD.observed AND NOT OLD.approved)=(NEW.observed AND NOT NEW.approved) THEN RETURN NEW; END IF;
    ELSIF NOT NEW.observed OR NEW.approved THEN RETURN NEW;
    END IF;
  ELSIF TG_TABLE_NAME='history_writer_cut' THEN
    IF (OLD.partition_no,OLD.account_route,OLD.account_id,OLD.barrier_version,OLD.barrier_at,OLD.origin_id)
       IS DISTINCT FROM
       (NEW.partition_no,NEW.account_route,NEW.account_id,NEW.barrier_version,NEW.barrier_at,NEW.origin_id)
       OR OLD.domain_generation>=NEW.domain_generation OR OLD.source_position>NEW.source_position
       OR NOT EXISTS (SELECT FROM core.history_family_domain WHERE singleton AND generation=NEW.domain_generation) THEN
      RAISE EXCEPTION 'History writer cut cannot be replaced' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  ELSIF TG_TABLE_NAME='history_writer_home' THEN
    IF (OLD.partition_no,OLD.node,OLD.epoch,OLD.origin_id) IS DISTINCT FROM
       (NEW.partition_no,NEW.node,NEW.epoch,NEW.origin_id) OR NEW.gap IS NULL
       OR (OLD.gap IS NOT NULL AND OLD.gap<>'historical-writer-origin-unavailable') THEN
      RAISE EXCEPTION 'History writer origin cannot be replaced' USING ERRCODE='23514';
    END IF;
  END IF;
  UPDATE core.history_family_domain SET generation=generation+1 WHERE singleton;
  RETURN NEW;
END;
$$;


--
-- Name: identity_original_sum(bigint[], bigint[], bigint[], bigint[], bigint[]); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.identity_original_sum(a bigint[], b bigint[], c bigint[], d bigint[], e bigint[]) RETURNS bigint[]
    LANGUAGE sql IMMUTABLE
    AS $$
 SELECT array_agg(a[i]+coalesce(b[i],0)+coalesce(c[i],0)+d[i]+coalesce(e[i],0) ORDER BY i)
 FROM generate_series(1,8) i
$$;


--
-- Name: identity_original_vector_valid(bigint[]); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.identity_original_vector_valid(v bigint[]) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
 SELECT array_ndims(v)=1 AND array_lower(v,1)=1 AND cardinality(v)=8
   AND NOT EXISTS(SELECT 1 FROM unnest(v) n WHERE n IS NULL OR n<0 OR n>9007199254740991)
$$;


--
-- Name: invalidate_relay_checkpoints(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.invalidate_relay_checkpoints() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE core.relay_checkpoint_reset SET revision = pg_current_xact_id() WHERE singleton;
  RETURN NULL;
END $$;


--
-- Name: lock_publication_authority(integer[]); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.lock_publication_authority(homes integer[]) RETURNS TABLE(home_no integer, generation uuid, epoch bigint)
    LANGUAGE plpgsql
    AS $$
DECLARE
  selected_home integer;
BEGIN
  FOR selected_home IN
    SELECT DISTINCT value FROM unnest(COALESCE(homes,'{}'::integer[])) AS requested(value)
    ORDER BY value
  LOOP
    RETURN QUERY
      SELECT authority.home_no,authority.generation,authority.epoch
      FROM core.publication_authority_epoch authority
      WHERE authority.home_no=selected_home
      FOR UPDATE;
  END LOOP;
END;
$$;


--
-- Name: mark_relay_head_change(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.mark_relay_head_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' OR (NEW.partition_no, NEW.position) IS DISTINCT FROM (OLD.partition_no, OLD.position) THEN
    NEW.relay_head_xid := pg_current_xact_id();
  END IF;
  RETURN NEW;
END $$;


--
-- Name: open_subject_subscription_v1(uuid, uuid); Type: FUNCTION; Schema: core; Owner: -
--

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


--
-- Name: operational_work_custody_guard(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.operational_work_custody_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE id uuid; p integer; own boolean;
BEGIN
  IF TG_TABLE_NAME='history_work' THEN
    IF TG_OP='DELETE' THEN
      IF OLD.owner='library.members-preparation' THEN
        RAISE EXCEPTION 'operational History inventory is permanent' USING ERRCODE='23514';
      END IF;
      RETURN OLD;
    END IF;
    IF NEW.owner IS DISTINCT FROM 'library.members-preparation' AND
       (TG_OP='INSERT' OR OLD.owner IS DISTINCT FROM 'library.members-preparation') THEN RETURN NEW; END IF;
    IF TG_OP='UPDATE' AND
       (to_jsonb(OLD)-ARRAY['state','owner_ready','retired_at','absence_verified']) IS DISTINCT FROM
       (to_jsonb(NEW)-ARRAY['state','owner_ready','retired_at','absence_verified']) THEN
      RAISE EXCEPTION 'operational History original inventory is immutable' USING ERRCODE='23514';
    END IF;
    id:=NEW.work_id; p:=NEW.partition_no;
    IF NOT (NEW.state='retired' OR NEW.absence_verified OR NEW.owner_ready) THEN RETURN NEW; END IF;
  ELSE
    IF TG_OP='DELETE' THEN
      IF OLD.artifact_type='durable-work/v1' AND substring(OLD.locator FROM 3 FOR 9)=convert_to('6f70776b-','UTF8') THEN
        RAISE EXCEPTION 'operational History inventory is permanent' USING ERRCODE='23514';
      END IF;
      RETURN OLD;
    END IF;
    IF NEW.artifact_type<>'durable-work/v1' THEN RETURN NEW; END IF;
    -- Namespace selects a probe only; the exact durable records below supply authority.
    IF substring(NEW.locator FROM 3 FOR 9)<>convert_to('6f70776b-','UTF8') THEN RETURN NEW; END IF;
    IF TG_TABLE_NAME='history_locator' AND NEW.state<>'minimized' THEN RETURN NEW; END IF;
    BEGIN id:=convert_from(substring(NEW.locator FROM 3),'UTF8')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN RETURN NEW; END;
    p:=NEW.partition_no;
  END IF;
  SELECT EXISTS(SELECT 1 FROM core.operational_work_original WHERE partition_no=p AND custody_id=id)
    OR EXISTS(SELECT 1 FROM core.operational_work_mapping WHERE partition_no=p AND custody_id=id) INTO own;
  IF own THEN
    RAISE EXCEPTION 'operational-work-source-currentness-unavailable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;


--
-- Name: operational_work_head_bound(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.operational_work_head_bound() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM core.operational_work_original o WHERE o.partition_no=NEW.partition_no AND
      o.custody_id=NEW.custody_id AND o.transaction_id=NEW.transaction_id AND o.workflow_id=NEW.workflow_id AND
      o.request_digest=NEW.request_digest AND o.deadline=NEW.deadline AND o.source_domain=NEW.domain AND
      o.source_epoch=NEW.epoch AND o.source_generation=NEW.generation AND o.source_position=NEW.position AND o.sealed) THEN
    RAISE EXCEPTION 'operational-work-native-position-binding-unavailable' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END; $$;


--
-- Name: operational_work_head_guard(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.operational_work_head_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE p core.partition; g bigint;
BEGIN
  IF TG_OP IN ('DELETE','TRUNCATE') THEN
    RAISE EXCEPTION 'operational History head is permanent' USING ERRCODE='23514';
  END IF;
  IF TG_OP='UPDATE' AND (NEW.partition_no<>OLD.partition_no OR NEW.domain<>OLD.domain OR
      NEW.position<>OLD.position+1) THEN
    RAISE EXCEPTION 'operational History head must advance exactly once' USING ERRCODE='23514';
  END IF;
  -- INSERT ON CONFLICT executes this BEFORE INSERT with position=1, then BEFORE UPDATE.
  IF TG_OP='INSERT' AND NEW.position<>1 THEN
    RAISE EXCEPTION 'operational History head must start at one' USING ERRCODE='23514';
  END IF;
  SELECT * INTO p FROM core.partition WHERE partition_no=NEW.partition_no FOR SHARE;
  SELECT generation INTO g FROM core.history_family_domain WHERE singleton FOR SHARE;
  IF p.write_state IS DISTINCT FROM 'active' OR p.epoch IS DISTINCT FROM NEW.epoch OR g IS DISTINCT FROM NEW.generation THEN
    RAISE EXCEPTION 'operational-work-source-restore-fence-changed' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;


--
-- Name: operational_work_immutable(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.operational_work_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP IN ('DELETE','TRUNCATE') THEN
    RAISE EXCEPTION 'operational History identity is permanent' USING ERRCODE='23514';
  END IF;
  IF TG_TABLE_NAME='operational_work_original' AND NOT OLD.sealed AND NEW.sealed AND
     (to_jsonb(OLD)-ARRAY['source_epoch','sealed'])=(to_jsonb(NEW)-ARRAY['source_epoch','sealed']) THEN
    RETURN NEW;
  END IF;
  IF OLD IS DISTINCT FROM NEW THEN
    RAISE EXCEPTION 'operational History identity is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;


--
-- Name: operational_work_mapping_stamp(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.operational_work_mapping_stamp() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.source_domain='legacy-unpositioned' THEN RETURN NEW; END IF;
  IF NEW.source->'stamp' IS DISTINCT FROM jsonb_build_object('domain',NEW.source_domain,
       'partition',NEW.source_partition,'epoch',NEW.source_epoch,'generation',NEW.source_generation::text,
       'position',NEW.source_position::text) OR
     NEW.source->>'position' IS DISTINCT FROM NEW.source_position::text OR
     NEW.source->>'transactionId' IS DISTINCT FROM NEW.source_transaction::text OR
     NEW.source->>'custodyId' IS DISTINCT FROM NEW.custody_id::text OR
     NEW.source->>'workflowId' IS DISTINCT FROM NEW.workflow_id OR
     NEW.source->>'digest' IS DISTINCT FROM encode(NEW.request_digest,'hex') OR
     NEW.source->>'gap' IS DISTINCT FROM 'operational-work-source-currentness-unavailable' THEN
    RAISE EXCEPTION 'operational-work-receiving-stamp-binding-changed' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;


--
-- Name: operational_work_position_binding(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.operational_work_position_binding() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE h core.operational_work_head;
BEGIN
  IF NEW.source_domain='legacy-unpositioned' THEN RETURN NEW; END IF;
  SELECT * INTO h FROM core.operational_work_head WHERE partition_no=NEW.partition_no FOR SHARE;
  IF h.position IS DISTINCT FROM NEW.source_position OR h.generation IS DISTINCT FROM NEW.source_generation OR
     h.custody_id IS DISTINCT FROM NEW.custody_id OR h.transaction_id IS DISTINCT FROM NEW.transaction_id OR
     h.workflow_id IS DISTINCT FROM NEW.workflow_id OR h.request_digest IS DISTINCT FROM NEW.request_digest OR
     h.deadline IS DISTINCT FROM NEW.deadline THEN
    RAISE EXCEPTION 'operational-work-native-position-binding-unavailable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;


--
-- Name: operational_work_require_native_seal(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.operational_work_require_native_seal() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE o core.operational_work_original; h core.operational_work_head; p core.partition; g bigint;
BEGIN
  SELECT * INTO STRICT o FROM core.operational_work_original
    WHERE partition_no=NEW.partition_no AND custody_id=NEW.custody_id;
  IF NOT o.sealed OR o.source_epoch IS NULL THEN
    RAISE EXCEPTION 'operational-work-native-commit-fence-unavailable' USING ERRCODE='23514';
  END IF;
  IF o.source_domain='legacy-unpositioned' THEN RETURN NULL; END IF;
  -- Executor already holds partition, family and head in that order. These exact reads verify
  -- the actual original, not a later head observation relabelled as an original position.
  SELECT * INTO p FROM core.partition WHERE partition_no=o.partition_no FOR SHARE;
  SELECT generation INTO g FROM core.history_family_domain WHERE singleton FOR SHARE;
  SELECT * INTO h FROM core.operational_work_head WHERE partition_no=o.partition_no FOR SHARE;
  IF p.write_state IS DISTINCT FROM 'active' OR p.epoch IS DISTINCT FROM o.source_epoch OR
    g IS DISTINCT FROM o.source_generation OR h.epoch IS DISTINCT FROM o.source_epoch OR
    h.generation IS DISTINCT FROM o.source_generation OR h.position IS DISTINCT FROM o.source_position OR
    h.custody_id IS DISTINCT FROM o.custody_id OR h.transaction_id IS DISTINCT FROM o.transaction_id OR
    h.workflow_id IS DISTINCT FROM o.workflow_id OR h.request_digest IS DISTINCT FROM o.request_digest OR
    h.deadline IS DISTINCT FROM o.deadline OR o.deadline<=floor(extract(epoch FROM clock_timestamp())*1000) THEN
    RAISE EXCEPTION 'operational-work-native-commit-fence-unavailable' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END; $$;


--
-- Name: operational_work_role_guard(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.operational_work_role_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE scope jsonb;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF OLD.artifact_type='durable-work/v1' AND substring(OLD.locator FROM 3 FOR 9)=convert_to('6f70776b-','UTF8') AND
       (OLD.partition_no,OLD.account_route,OLD.account_id,OLD.artifact_type,OLD.locator,OLD.roles,OLD.minimizer_version)
       IS DISTINCT FROM
       (NEW.partition_no,NEW.account_route,NEW.account_id,NEW.artifact_type,NEW.locator,NEW.roles,NEW.minimizer_version) THEN
      RAISE EXCEPTION 'operational History original roles are immutable' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.artifact_type<>'durable-work/v1' OR substring(NEW.locator FROM 3 FOR 9)<>convert_to('6f70776b-','UTF8') THEN RETURN NEW; END IF;
  SELECT o.scope INTO scope FROM core.operational_work_original o
    WHERE o.partition_no=NEW.partition_no AND o.custody_id=convert_from(substring(NEW.locator FROM 3),'UTF8')::uuid FOR SHARE;
  IF NOT FOUND THEN
    SELECT m.source->'scope' INTO scope FROM core.operational_work_mapping m
      WHERE m.partition_no=NEW.partition_no AND m.custody_id=convert_from(substring(NEW.locator FROM 3),'UTF8')::uuid FOR SHARE;
  END IF;
  IF scope IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM jsonb_to_recordset(scope->'accounts') a("accountRoute" integer,"accountId" uuid,roles integer)
    WHERE a."accountRoute"=NEW.account_route AND a."accountId"=NEW.account_id AND a.roles=NEW.roles) THEN
    RAISE EXCEPTION 'operational History original roles differ' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;


--
-- Name: operational_work_selected_continuation_bound(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.operational_work_selected_continuation_bound() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE parent core.operational_work_selection;
BEGIN
  SELECT * INTO parent FROM core.operational_work_selection
    WHERE partition_no=NEW.partition_no AND workflow_id=NEW.parent_workflow_id AND function_id=NEW.parent_function_id FOR SHARE;
  IF NOT FOUND OR parent.result->>'kind' IS DISTINCT FROM 'continue' OR
     parent.result->>'continuation' IS DISTINCT FROM NEW.workflow_id OR
     (parent.custody_id,parent.route,parent.owner_account_id,parent.collection_id,parent.episode_id) IS DISTINCT FROM
     (NEW.custody_id,NEW.route,NEW.owner_account_id,NEW.collection_id,NEW.episode_id) THEN
    RAISE EXCEPTION 'selected continuation lacks atomic parent result' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END; $$;


--
-- Name: operational_work_selection_guard(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.operational_work_selection_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP IN ('DELETE','TRUNCATE') THEN
    RAISE EXCEPTION 'selected operational association is permanent' USING ERRCODE='23514';
  END IF;
  IF TG_TABLE_NAME='operational_work_selection' THEN
    IF OLD.result IS NULL AND NEW.result IS NOT NULL AND
       (to_jsonb(OLD)-'result')=(to_jsonb(NEW)-'result') THEN RETURN NEW; END IF;
  END IF;
  IF OLD IS DISTINCT FROM NEW THEN
    RAISE EXCEPTION 'selected operational association is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;


--
-- Name: record_history_preserve_copy(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.record_history_preserve_copy() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'record history association is immutable' USING ERRCODE='23514'; END IF;
 IF (NEW.source_key,NEW.partition_no,NEW.artifact_type,NEW.locator,NEW.original_transaction,NEW.producer_version,NEW.coverage)
   IS DISTINCT FROM
   (OLD.source_key,OLD.partition_no,OLD.artifact_type,OLD.locator,OLD.original_transaction,OLD.producer_version,OLD.coverage)
   OR (OLD.original_position IS NOT NULL AND NEW.original_position IS DISTINCT FROM OLD.original_position)
   OR (OLD.state='minimized' AND NEW.state<>'minimized') THEN
   RAISE EXCEPTION 'record history association is immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: record_history_preserve_purge_set(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.record_history_preserve_purge_set() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='DELETE' OR (to_jsonb(NEW)-'next_attempt') IS DISTINCT FROM (to_jsonb(OLD)-'next_attempt') THEN
   RAISE EXCEPTION 'record history native set enrollment is immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: record_history_preserve_source_set(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.record_history_preserve_source_set() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'record history source set is immutable' USING ERRCODE='23514'; END IF;
 -- The one allowed enrichment is an exact native immutable snapshot after Source seal.
 IF to_jsonb(OLD)->>'metadata_state'='building' AND to_jsonb(NEW)->>'metadata_state'='native-snapshot' THEN
  IF (to_jsonb(NEW)-ARRAY['original_position','metadata_state','snapshot_digest','member_count'])
     IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['original_position','metadata_state','snapshot_digest','member_count'])
     OR (OLD.original_position IS NOT NULL AND NEW.original_position IS DISTINCT FROM OLD.original_position) THEN
   RAISE EXCEPTION 'record history source set is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 IF (to_jsonb(NEW)-ARRAY['original_position','state','next_attempt','gap'])
   IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['original_position','state','next_attempt','gap'])
   OR (OLD.original_position IS NOT NULL AND NEW.original_position IS DISTINCT FROM OLD.original_position)
   OR (to_jsonb(OLD)->>'state'='minimized' AND to_jsonb(NEW)->>'state'<>'minimized') THEN
   RAISE EXCEPTION 'record history source set is immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: refresh_partition_coverage(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.refresh_partition_coverage() RETURNS void
    LANGUAGE sql
    AS $$
  UPDATE core.partition_coverage SET generation=gen_random_uuid(),ready=EXISTS (
    SELECT 1 FROM core.partition p JOIN core.partition_coverage_node n
      ON n.node_key=sha256(convert_to(p.node,'UTF8')) AND n.node=p.node COLLATE "C"
    WHERE p.partition_no=0 AND p.write_state='active' AND p.moved_to IS NULL AND n.active_count=4096
  ) WHERE singleton;
$$;


--
-- Name: register_trash(integer, uuid, text, text, text, timestamp with time zone, uuid); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.register_trash(p_route integer, p_owner uuid, p_kind text, p_resource text, p_parent text, p_deleted timestamp with time zone, p_episode uuid) RETURNS uuid
    LANGUAGE sql
    AS $$
    INSERT INTO core.trash_item(route, owner_id, kind, resource_id, parent_id, deleted_at, deletion_id, restore_until)
    VALUES (p_route, p_owner, p_kind, p_resource, p_parent, p_deleted, COALESCE(p_episode, gen_random_uuid()),
            p_deleted + interval '720 hours')
    RETURNING deletion_id
$$;


--
-- Name: reset_publication_authority_on_move(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.reset_publication_authority_on_move() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(NEW.node,NEW.write_state,NEW.moved_to,NEW.epoch)
       IS DISTINCT FROM ROW(OLD.node,OLD.write_state,OLD.moved_to,OLD.epoch) THEN
    UPDATE core.publication_authority_epoch
       SET generation=gen_random_uuid(),epoch=0,writer_xid=NULL
     WHERE home_no=NEW.partition_no;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: retain_subject_original_v1(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.retain_subject_original_v1() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN RAISE EXCEPTION 'Subject subscription requires original retirement evidence' USING ERRCODE='23514'; END $$;


--
-- Name: staff_audit_target(text, jsonb); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.staff_audit_target(command text, result jsonb) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT CASE
    WHEN command IN ('access.exposure.open', 'access.exposure.close') THEN result->>'group'
    WHEN command IN ('access.account.suspend', 'access.account.reinstate', 'access.account.set_rate_tier',
                     'access.agent-verification.approve', 'access.agent-verification.reject',
                     'access.agent-verification.revoked', 'access.agent-claim.revoke') THEN result->>'accountId'
    WHEN command IN ('access.grant.create', 'access.grant.change', 'access.grant.revoke',
                     'access.role-grant.create', 'access.role-grant.change', 'access.role-grant.revoke')
         AND result#>>'{resource,id}' = '00000000-0000-8000-8000-000000000000'
      THEN coalesce(result#>>'{subject,id}', result#>>'{subject,kind}')
    WHEN command IN ('content.moderation:takedown', 'content.moderation.revision-restriction',
                     'content.manuscript.takedown', 'content.manuscript.restrict-revision') THEN result->>'targetId'
    WHEN command = 'content.media.takedown' THEN result->>'mediaId'
    WHEN command IN ('content.report.dismiss', 'content.report.triage') THEN result->>'reportId'
    WHEN command IN ('definitions.publish', 'definitions.activate', 'definition_catalogues.publish_artifact')
      THEN result->>'digest'
    WHEN command = 'definition_catalogues.activate' THEN result#>>'{pin,rootDigest}'
    WHEN command = 'subject.decide' AND result#>>'{acceptance,context}' = '00000000-0000-8000-8000-000000000000'
         AND result#>>'{acceptance,decision}' IN ('accept', 'reject') THEN result#>>'{acceptance,candidate}'
    WHEN command = 'content.resolve-appeal' THEN result->>'id'
  END
$$;


--
-- Name: stamp_agent_identity_inventory_restore(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.stamp_agent_identity_inventory_restore() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 SELECT restore_generation INTO STRICT NEW.restore_generation
   FROM dbos.workflow_writer_fence_domain WHERE singleton FOR SHARE;
 RETURN NEW;
END; $$;


--
-- Name: subject_cleanup_allowed_v1(integer, integer, bigint, text); Type: FUNCTION; Schema: core; Owner: -
--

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


--
-- Name: subject_membership_revision_v1(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.subject_membership_revision_v1() RETURNS bigint
    LANGUAGE sql
    AS $$
  SELECT d.revision FROM core.subject_retention_domain d
  JOIN core.publication_authority_epoch a ON a.home_no=0 AND a.generation=d.registration_generation
  JOIN dbos.workflow_writer_fence_domain r ON r.singleton AND r.restore_generation=d.restore_generation
  WHERE d.singleton AND NOT d.fenced AND d.store_identity=core.subject_retention_store_v1()
  FOR SHARE OF d,r
$$;


--
-- Name: subject_retention_heads_v1(integer); Type: FUNCTION; Schema: core; Owner: -
--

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


--
-- Name: subject_retention_store_v1(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.subject_retention_store_v1() RETURNS text
    LANGUAGE sql STABLE
    AS $$
  SELECT c.system_identifier::text||'/'||d.oid::text||'/'||left(pg_walfile_name(pg_current_wal_insert_lsn()),8)
  FROM pg_control_system() c JOIN pg_database d ON d.datname=current_database()
$$;


--
-- Name: trash_until(integer, text, uuid, uuid); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.trash_until(home integer, family text, source_id uuid, episode uuid) RETURNS timestamp with time zone
    LANGUAGE sql STABLE
    AS $$
    SELECT restore_until FROM core.trash_item
    WHERE route=home AND kind=family AND resource_id=source_id::text AND deletion_id=episode AND cleared_at IS NULL
$$;


--
-- Name: validate_agent_identity_inventory(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.validate_agent_identity_inventory() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE i core.agent_identity_inventory; slot record; c core.agent_identity_history_copy; n integer;
 expected_types text[]; expected_receipt bytea; expected_event bytea; kind_id integer;
BEGIN
 SELECT * INTO STRICT i FROM core.agent_identity_inventory WHERE partition_no=NEW.partition_no AND source_route=NEW.source_route
   AND source_account_id=NEW.source_account_id AND source_direction=NEW.source_direction AND source_receipt_id=NEW.source_receipt_id;
 IF TG_OP='UPDATE' AND OLD.state='sealed' THEN RETURN NEW; END IF;
 expected_types:=CASE WHEN i.native_command_kind='access.agent-verification.pending'
   THEN ARRAY['com.rezics.access.account-updated.v1'] ELSE
   ARRAY['com.rezics.access.agent-verification.reversing.v1','com.rezics.access.account-updated.v1'] END;
 kind_id:=CASE i.native_command_kind WHEN 'access.agent-verification.pending' THEN 3
   WHEN 'access.agent-verification.released' THEN 4 WHEN 'access.agent-verification.revoked' THEN 5
   WHEN 'access.agent-verification.deleted' THEN 6 ELSE NULL END;
 IF i.state<>'sealed' OR kind_id IS NULL OR i.expected_event_types IS DISTINCT FROM expected_types OR
   cardinality(i.expected_locators)<>cardinality(expected_types)+1 OR NOT EXISTS (
     SELECT 1 FROM core.agent_identity_sdk_obligation o WHERE o.partition_no=i.partition_no AND o.source_route=i.source_route
       AND o.source_account_id=i.source_account_id AND o.source_direction=i.source_direction AND o.source_receipt_id=i.source_receipt_id
       AND o.generation=i.generation) THEN
   RAISE EXCEPTION 'Original identity serializer inventory incomplete' USING ERRCODE='23514';
 END IF;
 PERFORM 1 FROM core.partition p,core.history_family_domain d WHERE p.partition_no=i.partition_no AND p.write_state='active'
   AND p.epoch=i.source_epoch AND p.epoch=i.receiver_epoch AND p.position=i.source_position AND d.singleton
   AND d.generation=i.domain_generation FOR SHARE OF p,d;
 IF NOT FOUND THEN RAISE EXCEPTION 'Identity inventory native fence changed' USING ERRCODE='23514'; END IF;
 -- Match the actual executor codec bytes, including current key version and token.
 expected_receipt:=decode('0101','hex') || substring(int4send(i.partition_no) from 3 for 2) || decode('01','hex') ||
   uuid_send(i.native_principal_id) || int4send(kind_id) ||
   substring(int4send(split_part(i.native_receipt_key,'.',2)::integer) from 3 for 2) ||
   decode(translate(split_part(i.native_receipt_key,'.',3),'-_','+/') || '=', 'base64');
 IF i.expected_locators[1] IS DISTINCT FROM expected_receipt THEN
   RAISE EXCEPTION 'Identity inventory receipt codec mismatch' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM core.receipt r WHERE r.partition_no=i.partition_no AND r.transaction_id=i.source_transaction_id
   AND r.principal_kind=i.native_principal_kind AND r.principal_id=i.native_principal_id AND r.command_kind=i.native_command_kind
   AND r.idempotency_key=i.native_receipt_key AND r.epoch=i.source_epoch AND r.position=i.source_position
   AND r.xmin::text=pg_current_xact_id()::text;
 IF NOT FOUND THEN RAISE EXCEPTION 'Identity inventory lacks original physical receipt' USING ERRCODE='23514'; END IF;
 FOR slot IN SELECT locator,ordinal FROM unnest(i.expected_locators) WITH ORDINALITY AS e(locator,ordinal) LOOP
   SELECT * INTO c FROM core.agent_identity_history_copy WHERE partition_no=i.partition_no AND source_route=i.source_route
     AND source_account_id=i.source_account_id AND source_direction=i.source_direction AND source_receipt_id=i.source_receipt_id
     AND artifact_type=CASE WHEN slot.ordinal=1 THEN 'command-receipt/v1' ELSE 'outbox-event/v1' END AND locator=slot.locator;
   IF NOT FOUND THEN
     RAISE EXCEPTION 'Identity inventory lacks actual expected serializer association' USING ERRCODE='23514'; END IF;
   IF slot.ordinal>1 THEN
     expected_event:=decode('0102','hex') || substring(int4send(i.partition_no) from 3 for 2) || int8send(i.source_position) ||
       substring(int4send((slot.ordinal-2)::integer) from 3 for 2);
     PERFORM 1 FROM core.outbox o WHERE o.partition_no=i.partition_no AND o.epoch=i.source_epoch
       AND o.position=i.source_position AND o.event_seq=slot.ordinal-2 AND o.type=expected_types[(slot.ordinal-1)::integer]
       AND o.xmin::text=pg_current_xact_id()::text;
     IF NOT FOUND OR slot.locator IS DISTINCT FROM expected_event THEN
       RAISE EXCEPTION 'Identity inventory lacks actual expected outbox slot' USING ERRCODE='23514'; END IF;
   END IF;
 END LOOP;
 SELECT count(*) INTO n FROM (SELECT 1 FROM core.agent_identity_history_copy WHERE partition_no=i.partition_no AND source_route=i.source_route
   AND source_account_id=i.source_account_id AND source_direction=i.source_direction AND source_receipt_id=i.source_receipt_id LIMIT 4) c;
 IF n<>cardinality(i.expected_locators) THEN RAISE EXCEPTION 'Identity inventory has unexpected serializer copies' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;


--
-- Name: validate_agent_identity_recovery_inventory(); Type: FUNCTION; Schema: core; Owner: -
--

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


--
-- Name: validate_agent_identity_work_source(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.validate_agent_identity_work_source() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM access.agent_identity_intent i
   WHERE i.route=get_byte(uuid_send((NEW.source_key::jsonb->>1)::uuid),10)*256+
                 get_byte(uuid_send((NEW.source_key::jsonb->>1)::uuid),11)
     AND i.account_id=(NEW.source_key::jsonb->>1)::uuid
     AND i.direction=NEW.source_key::jsonb->>0 AND i.receipt_id=(NEW.source_key::jsonb->>2)::uuid
     AND i.source_partition=NEW.partition_no AND i.source_epoch=(NEW.source->>'epoch')::integer
     AND i.source_position=(NEW.source->>'position')::bigint
     AND i.source_transaction_id=(NEW.source->>'transactionId')::uuid
     AND i.intent_digest=NEW.source->>'digest' AND i.release=NEW.source->>'release'
     AND i.workflow_id=NEW.source->>'workflowId'
     AND i.xmin::text=pg_current_xact_id()::text
 ) OR NEW.source_key<>NEW.source->>'key' OR NEW.partition_no<>(NEW.source->>'partition')::integer THEN
   RAISE EXCEPTION 'SDK association lacks actual original Account source command' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: work_history_block(text); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_block(reason text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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


--
-- Name: work_history_capture(text, text, text, text, text, text, boolean); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_capture(family text, operation text, id text, payload text, detail text, child text, incomplete boolean) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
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
END $_$;


--
-- Name: work_history_child(text, text); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_child(parent text, child text) RETURNS boolean
    LANGUAGE sql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT parent<>child AND split_part(parent,':',1) IN ('community-account-erasure','content-account-erasure')
    AND split_part(parent,':',1)=split_part(child,':',1)
    AND split_part(parent,':',2)=split_part(child,':',2)
    AND EXISTS (SELECT FROM core.work_history_sdk WHERE actual=sha256(convert_to(parent,'UTF8')) AND kind='job')
$$;


--
-- Name: work_history_confirm_event(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_confirm_event() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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


--
-- Name: work_history_enroll(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_enroll() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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


--
-- Name: work_history_event(text, text, text, jsonb); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_event(actual text, queue text, shard text, args jsonb) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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


--
-- Name: work_history_event_change(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_event_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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


--
-- Name: work_history_event_guards(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_event_guards() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT (SELECT count(*) FROM pg_trigger WHERE tgenabled='A' AND (tgrelid,tgname,tgfoid) IN (
    ('core.outbox'::regclass,'history_outbox_writer','core.history_require_writer()'::regprocedure),
    ('core.receipt'::regclass,'history_receipt_writer','core.history_require_writer()'::regprocedure),
    ('core.outbox'::regclass,'work_history_event_change','core.work_history_event_change()'::regprocedure)
  ))=3
$$;


--
-- Name: work_history_guards(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_guards() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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


--
-- Name: work_history_job(text, text, text, text, jsonb); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_job(actual text, name text, queue text, shard text, args jsonb) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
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
END $_$;


--
-- Name: work_history_locator(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_locator() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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


--
-- Name: work_history_preserve(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_preserve() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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


--
-- Name: work_history_receive(uuid); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_receive(id uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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


--
-- Name: work_history_result(text, text, text); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_result(name text, step text, payload text) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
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
END $_$;


--
-- Name: work_history_schedule(text, text, text, text, jsonb); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_schedule(actual text, name text, queue text, slot text, envelope jsonb) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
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
END $_$;


--
-- Name: work_history_schedule_contract(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_schedule_contract() RETURNS TABLE(workflow text, slot text, cron text, queue text, steps text[])
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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


--
-- Name: history_work; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_work (
    partition_no integer NOT NULL,
    work_id uuid NOT NULL,
    request_digest bytea NOT NULL,
    state text DEFAULT 'pending'::text NOT NULL,
    owner_ready boolean DEFAULT false NOT NULL,
    retired_at timestamp with time zone,
    owner text,
    request jsonb,
    scope jsonb,
    source_partition integer,
    source_transaction uuid,
    admitted boolean DEFAULT false NOT NULL,
    absence_verified boolean DEFAULT false NOT NULL,
    CONSTRAINT history_work_check CHECK (((state <> 'ready'::text) OR owner_ready)),
    CONSTRAINT history_work_check1 CHECK (((state = 'retired'::text) = (retired_at IS NOT NULL))),
    CONSTRAINT history_work_owner_check CHECK ((owner ~ '^[a-z][a-z0-9_.-]{0,95}$'::text)),
    CONSTRAINT history_work_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT history_work_request_check CHECK ((octet_length((request)::text) <= 65536)),
    CONSTRAINT history_work_request_digest_check CHECK ((octet_length(request_digest) = 32)),
    CONSTRAINT history_work_scope_check CHECK ((octet_length((scope)::text) <= 16384)),
    CONSTRAINT history_work_source_partition_check CHECK (((source_partition >= 0) AND (source_partition <= 4095))),
    CONSTRAINT history_work_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'ready'::text, 'retired'::text])))
);


--
-- Name: work_history_scope(core.history_work); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_scope(w core.history_work) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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


--
-- Name: work_history_transfer_clean(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_transfer_clean() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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


--
-- Name: work_history_watch(); Type: FUNCTION; Schema: core; Owner: -
--

CREATE FUNCTION core.work_history_watch() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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


--
-- Name: agent_identity_history_copy; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.agent_identity_history_copy (
    partition_no integer NOT NULL,
    source_route integer NOT NULL,
    source_account_id uuid NOT NULL,
    source_direction text NOT NULL COLLATE pg_catalog."C",
    source_receipt_id uuid NOT NULL,
    source_digest text NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    source_transaction_id uuid NOT NULL,
    artifact_type text NOT NULL COLLATE pg_catalog."C",
    locator bytea NOT NULL,
    writer_version integer NOT NULL,
    receiver_epoch integer NOT NULL,
    domain_generation bigint NOT NULL,
    CONSTRAINT agent_identity_history_copy_artifact_type_check CHECK ((artifact_type = ANY (ARRAY['command-receipt/v1'::text, 'outbox-event/v1'::text]))),
    CONSTRAINT agent_identity_history_copy_check CHECK ((source_route = ((get_byte(uuid_send(source_account_id), 10) * 256) + get_byte(uuid_send(source_account_id), 11)))),
    CONSTRAINT agent_identity_history_copy_check1 CHECK ((partition_no = (source_route / 16))),
    CONSTRAINT agent_identity_history_copy_domain_generation_check CHECK ((domain_generation > 0)),
    CONSTRAINT agent_identity_history_copy_locator_check CHECK (((octet_length(locator) >= 1) AND (octet_length(locator) <= 256))),
    CONSTRAINT agent_identity_history_copy_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT agent_identity_history_copy_receiver_epoch_check CHECK ((receiver_epoch > 0)),
    CONSTRAINT agent_identity_history_copy_source_digest_check CHECK ((source_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT agent_identity_history_copy_source_direction_check CHECK ((source_direction = ANY (ARRAY['account-agent.verify'::text, 'account-agent.unverify'::text]))),
    CONSTRAINT agent_identity_history_copy_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT agent_identity_history_copy_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT agent_identity_history_copy_source_route_check CHECK (((source_route >= 0) AND (source_route <= 65535))),
    CONSTRAINT agent_identity_history_copy_writer_version_check CHECK ((writer_version = 1))
);


--
-- Name: agent_identity_inventory; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.agent_identity_inventory (
    partition_no integer NOT NULL,
    source_route integer NOT NULL,
    source_account_id uuid NOT NULL,
    source_direction text NOT NULL COLLATE pg_catalog."C",
    source_receipt_id uuid NOT NULL,
    source_digest text NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    source_transaction_id uuid NOT NULL,
    producer_version integer NOT NULL,
    conversion_coverage text NOT NULL,
    generation bigint DEFAULT 1 NOT NULL,
    receiver_epoch integer NOT NULL,
    domain_generation bigint NOT NULL,
    native_writer_state text DEFAULT 'closed'::text NOT NULL,
    native_command_kind text NOT NULL,
    native_principal_kind text NOT NULL,
    native_principal_id uuid NOT NULL,
    native_receipt_key text NOT NULL,
    state text DEFAULT 'declared'::text NOT NULL,
    expected_locators bytea[],
    expected_event_types text[],
    restore_generation uuid,
    CONSTRAINT agent_identity_inventory_check CHECK ((partition_no = (source_route / 16))),
    CONSTRAINT agent_identity_inventory_check1 CHECK ((((state = 'declared'::text) AND (expected_locators IS NULL) AND (expected_event_types IS NULL)) OR ((state = 'sealed'::text) AND ((cardinality(expected_locators) >= 2) AND (cardinality(expected_locators) <= 3)) AND (cardinality(expected_event_types) = (cardinality(expected_locators) - 1))))),
    CONSTRAINT agent_identity_inventory_conversion_coverage_check CHECK ((conversion_coverage = 'native-receipt-outbox/v1'::text)),
    CONSTRAINT agent_identity_inventory_domain_generation_check CHECK ((domain_generation > 0)),
    CONSTRAINT agent_identity_inventory_generation_check CHECK ((generation > 0)),
    CONSTRAINT agent_identity_inventory_native_principal_kind_check CHECK ((native_principal_kind = 'account'::text)),
    CONSTRAINT agent_identity_inventory_native_writer_state_check CHECK ((native_writer_state = 'closed'::text)),
    CONSTRAINT agent_identity_inventory_producer_version_check CHECK ((producer_version = 1)),
    CONSTRAINT agent_identity_inventory_receiver_epoch_check CHECK ((receiver_epoch > 0)),
    CONSTRAINT agent_identity_inventory_source_digest_check CHECK ((source_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT agent_identity_inventory_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT agent_identity_inventory_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT agent_identity_inventory_state_check CHECK ((state = ANY (ARRAY['declared'::text, 'sealed'::text])))
);


--
-- Name: agent_identity_recovery_inventory; Type: TABLE; Schema: core; Owner: -
--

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
    CONSTRAINT agent_identity_recovery_inventory_accounts_check CHECK (((jsonb_typeof(expected_accounts) = 'array'::text) AND ((jsonb_array_length(expected_accounts) >= 1) AND (jsonb_array_length(expected_accounts) <= 64)))),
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
    CONSTRAINT agent_identity_recovery_inventory_writer_check CHECK ((native_writer_state = ANY (ARRAY['open'::text, 'closed'::text])))
);


--
-- Name: agent_identity_sdk_obligation; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.agent_identity_sdk_obligation (
    partition_no integer NOT NULL,
    source_route integer NOT NULL,
    source_account_id uuid NOT NULL,
    source_direction text NOT NULL COLLATE pg_catalog."C",
    source_receipt_id uuid NOT NULL,
    generation bigint DEFAULT 1 NOT NULL,
    workflow_id text NOT NULL,
    delivery_key text NOT NULL,
    handoff_partition integer NOT NULL,
    handoff_epoch integer NOT NULL,
    handoff_position bigint NOT NULL,
    handoff_transaction_id uuid NOT NULL,
    handoff_event_type text NOT NULL,
    future_writer_state text DEFAULT 'pending-recording-port'::text NOT NULL,
    CONSTRAINT agent_identity_sdk_obligation_future_writer_state_check CHECK ((future_writer_state = 'pending-recording-port'::text)),
    CONSTRAINT agent_identity_sdk_obligation_generation_check CHECK ((generation > 0)),
    CONSTRAINT agent_identity_sdk_obligation_handoff_epoch_check CHECK ((handoff_epoch > 0)),
    CONSTRAINT agent_identity_sdk_obligation_handoff_partition_check CHECK (((handoff_partition >= 0) AND (handoff_partition <= 4095))),
    CONSTRAINT agent_identity_sdk_obligation_handoff_position_check CHECK ((handoff_position > 0))
);


--
-- Name: agent_identity_work; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.agent_identity_work (
    custody_id uuid NOT NULL,
    workflow_id text NOT NULL COLLATE pg_catalog."C",
    source_key text NOT NULL COLLATE pg_catalog."C",
    approval jsonb,
    source jsonb,
    accounts jsonb NOT NULL,
    receiver_epoch integer NOT NULL,
    receiver_generation bigint NOT NULL,
    writer_version integer DEFAULT 1 NOT NULL,
    receiver_xid xid8 DEFAULT pg_current_xact_id() NOT NULL,
    creation_captured boolean DEFAULT false NOT NULL,
    request_digest bytea,
    sdk_retirement_receipt jsonb,
    history_authority jsonb,
    sdk_readiness jsonb,
    sdk_closure jsonb,
    CONSTRAINT agent_identity_history_closure_pair CHECK (((sdk_closure IS NULL) OR (sdk_retirement_receipt IS NOT NULL))),
    CONSTRAINT agent_identity_history_readiness_pair CHECK (((history_authority IS NULL) = (sdk_readiness IS NULL))),
    CONSTRAINT agent_identity_work_accounts_check CHECK (((jsonb_array_length(accounts) >= 1) AND (jsonb_array_length(accounts) <= 64))),
    CONSTRAINT agent_identity_work_approval_check CHECK ((octet_length((approval)::text) <= 4096)),
    CONSTRAINT agent_identity_work_check CHECK (((approval IS NOT NULL) OR (source IS NOT NULL))),
    CONSTRAINT agent_identity_work_history_authority_check CHECK ((octet_length((history_authority)::text) <= 32768)),
    CONSTRAINT agent_identity_work_receiver_epoch_check CHECK ((receiver_epoch > 0)),
    CONSTRAINT agent_identity_work_receiver_generation_check CHECK ((receiver_generation > 0)),
    CONSTRAINT agent_identity_work_request_digest_check CHECK ((octet_length(request_digest) = 32)),
    CONSTRAINT agent_identity_work_sdk_closure_check CHECK ((octet_length((sdk_closure)::text) <= 8192)),
    CONSTRAINT agent_identity_work_sdk_readiness_check CHECK ((octet_length((sdk_readiness)::text) <= 65536)),
    CONSTRAINT agent_identity_work_sdk_retirement_receipt_check CHECK (((sdk_retirement_receipt IS NULL) OR ((octet_length((sdk_retirement_receipt)::text) <= 16384) AND (jsonb_typeof(sdk_retirement_receipt) = 'object'::text) AND (jsonb_typeof((sdk_retirement_receipt -> 'fence'::text)) = 'object'::text) AND ((sdk_retirement_receipt -> 'fence'::text) ?& ARRAY['workflowID'::text, 'generation'::text, 'closureID'::text, 'closedAt'::text])))),
    CONSTRAINT agent_identity_work_source_check CHECK ((octet_length((source)::text) <= 4096)),
    CONSTRAINT agent_identity_work_source_key_check CHECK ((octet_length(source_key) <= 256)),
    CONSTRAINT agent_identity_work_workflow_id_check CHECK ((octet_length(workflow_id) <= 256)),
    CONSTRAINT agent_identity_work_writer_version_check CHECK ((writer_version = 1))
);


--
-- Name: agent_identity_work_source; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.agent_identity_work_source (
    partition_no integer NOT NULL,
    source_key text NOT NULL COLLATE pg_catalog."C",
    custody_id uuid NOT NULL,
    source jsonb NOT NULL,
    source_generation bigint NOT NULL,
    writer_version integer DEFAULT 1 NOT NULL,
    CONSTRAINT agent_identity_work_source_source_check CHECK ((octet_length((source)::text) <= 4096)),
    CONSTRAINT agent_identity_work_source_source_generation_check CHECK ((source_generation > 0)),
    CONSTRAINT agent_identity_work_source_source_key_check CHECK ((octet_length(source_key) <= 256)),
    CONSTRAINT agent_identity_work_source_writer_version_check CHECK ((writer_version = 1))
);


--
-- Name: consumer_checkpoint; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.consumer_checkpoint (
    partition_no integer NOT NULL,
    consumer text NOT NULL,
    epoch integer,
    "position" bigint DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT consumer_checkpoint_check CHECK (((epoch IS NULL) = ("position" = 0))),
    CONSTRAINT consumer_checkpoint_consumer_check CHECK ((consumer ~ '^[a-z][a-z0-9_]{0,62}$'::text)),
    CONSTRAINT consumer_checkpoint_epoch_check CHECK ((epoch > 0)),
    CONSTRAINT consumer_checkpoint_position_check CHECK (("position" >= 0))
);


--
-- Name: consumer_lag; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.consumer_lag (
    consumer text NOT NULL,
    oldest_pending_at timestamp with time zone,
    observed_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT consumer_lag_consumer_check CHECK ((consumer ~ '^[a-z][a-z0-9_]{0,62}$'::text))
);


--
-- Name: history_event_consumer; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_event_consumer (
    partition_no integer NOT NULL,
    "position" bigint NOT NULL,
    event_seq integer NOT NULL,
    consumer text NOT NULL COLLATE pg_catalog."C",
    workflow_id text NOT NULL,
    state text DEFAULT 'open'::text NOT NULL,
    coordinate_only boolean DEFAULT false NOT NULL,
    CONSTRAINT history_event_consumer_consumer_check CHECK ((consumer ~ '^[a-z][a-z0-9_]{0,62}$'::text)),
    CONSTRAINT history_event_consumer_coordinate_only_check CHECK (((NOT coordinate_only) OR (state = 'completed'::text))),
    CONSTRAINT history_event_consumer_event_seq_check CHECK (((event_seq >= 0) AND (event_seq <= 999))),
    CONSTRAINT history_event_consumer_position_check CHECK (("position" > 0)),
    CONSTRAINT history_event_consumer_state_check CHECK ((state = ANY (ARRAY['open'::text, 'completed'::text, 'transferred'::text, 'suppressed'::text]))),
    CONSTRAINT history_event_consumer_workflow_id_check CHECK ((octet_length(workflow_id) <= 256))
);


--
-- Name: history_family_coverage; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_family_coverage (
    family text NOT NULL,
    account_route integer NOT NULL,
    account_id uuid NOT NULL,
    barrier_version integer NOT NULL,
    barrier_at text NOT NULL,
    definition_digest text NOT NULL,
    domain_generation bigint NOT NULL,
    fence_revision bigint NOT NULL,
    partition_cursor integer DEFAULT '-1'::integer NOT NULL,
    current_partition integer,
    artifact_type text COLLATE pg_catalog."C",
    locator bytea,
    phase text DEFAULT 'scan'::text NOT NULL,
    gap text,
    proof_id uuid,
    next_run timestamp with time zone DEFAULT now() NOT NULL,
    applicable boolean DEFAULT false NOT NULL,
    CONSTRAINT history_family_coverage_barrier_version_check CHECK ((barrier_version > 0)),
    CONSTRAINT history_family_coverage_check CHECK (((artifact_type IS NULL) = (locator IS NULL))),
    CONSTRAINT history_family_coverage_check1 CHECK (((phase = 'complete'::text) = (proof_id IS NOT NULL))),
    CONSTRAINT history_family_coverage_check2 CHECK (((phase = 'pending'::text) = (gap IS NOT NULL))),
    CONSTRAINT history_family_coverage_current_partition_check CHECK (((current_partition >= 0) AND (current_partition <= 4095))),
    CONSTRAINT history_family_coverage_gap_check CHECK ((octet_length(gap) <= 256)),
    CONSTRAINT history_family_coverage_locator_check CHECK (((octet_length(locator) >= 1) AND (octet_length(locator) <= 256))),
    CONSTRAINT history_family_coverage_partition_cursor_check CHECK (((partition_cursor >= '-1'::integer) AND (partition_cursor <= 4095))),
    CONSTRAINT history_family_coverage_phase_check CHECK ((phase = ANY (ARRAY['scan'::text, 'pending'::text, 'complete'::text])))
);


--
-- Name: history_family_definition; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_family_definition (
    family text NOT NULL,
    version integer NOT NULL,
    digest text NOT NULL,
    registry_digest text NOT NULL,
    sources jsonb NOT NULL,
    admit_cursor uuid,
    admission_complete boolean DEFAULT false NOT NULL,
    CONSTRAINT history_family_definition_digest_check CHECK ((digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT history_family_definition_family_check CHECK ((family = ANY (ARRAY['access'::text, 'commerce'::text, 'community'::text, 'content'::text, 'library'::text, 'rating'::text, 'semantic'::text, 'zones'::text, 'imports'::text]))),
    CONSTRAINT history_family_definition_registry_digest_check CHECK ((registry_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT history_family_definition_sources_check CHECK (((jsonb_typeof(sources) = 'array'::text) AND ((jsonb_array_length(sources) >= 1) AND (jsonb_array_length(sources) <= 256)))),
    CONSTRAINT history_family_definition_version_check CHECK ((version > 0))
);


--
-- Name: history_family_domain; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_family_domain (
    singleton boolean DEFAULT true NOT NULL,
    generation bigint DEFAULT 1 NOT NULL,
    CONSTRAINT history_family_domain_generation_check CHECK ((generation > 0)),
    CONSTRAINT history_family_domain_singleton_check CHECK (singleton)
);


--
-- Name: history_family_enrollment; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_family_enrollment (
    family text NOT NULL,
    account_route integer NOT NULL,
    account_id uuid NOT NULL,
    partition_no integer NOT NULL,
    artifact_type text NOT NULL COLLATE pg_catalog."C",
    producer text NOT NULL,
    producer_version integer NOT NULL,
    definition_digest text NOT NULL,
    barrier_version integer NOT NULL,
    barrier_at text NOT NULL,
    partition_epoch integer NOT NULL,
    source_cut bytea NOT NULL,
    CONSTRAINT history_family_enrollment_artifact_type_check CHECK ((artifact_type = ANY (ARRAY['command-receipt/v1'::text, 'outbox-event/v1'::text, 'durable-work/v1'::text]))),
    CONSTRAINT history_family_enrollment_barrier_version_check CHECK ((barrier_version > 0)),
    CONSTRAINT history_family_enrollment_definition_digest_check CHECK ((definition_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT history_family_enrollment_partition_epoch_check CHECK ((partition_epoch > 0)),
    CONSTRAINT history_family_enrollment_producer_check CHECK ((producer ~ '^[a-z][A-Za-z0-9_.:-]{0,95}$'::text)),
    CONSTRAINT history_family_enrollment_producer_version_check CHECK ((producer_version > 0)),
    CONSTRAINT history_family_enrollment_source_cut_check CHECK (((octet_length(source_cut) >= 1) AND (octet_length(source_cut) <= 256)))
);


--
-- Name: history_family_fence; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_family_fence (
    account_route integer NOT NULL,
    account_id uuid NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    CONSTRAINT history_family_fence_revision_check CHECK ((revision > 0))
);


--
-- Name: history_family_watch; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_family_watch (
    partition_no integer NOT NULL,
    artifact_type text NOT NULL COLLATE pg_catalog."C",
    locator bytea NOT NULL,
    source_key jsonb NOT NULL,
    CONSTRAINT history_family_watch_source_key_check CHECK ((octet_length((source_key)::text) <= 1024))
);


--
-- Name: history_locator; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_locator (
    partition_no integer NOT NULL,
    account_route integer NOT NULL,
    account_id uuid NOT NULL,
    artifact_type text NOT NULL COLLATE pg_catalog."C",
    locator bytea NOT NULL,
    roles integer NOT NULL,
    minimizer_version integer NOT NULL,
    state text DEFAULT 'pending'::text NOT NULL,
    proof_barrier uuid,
    CONSTRAINT history_locator_account_route_check CHECK (((account_route >= 0) AND (account_route <= 65535))),
    CONSTRAINT history_locator_artifact_type_check CHECK ((artifact_type = ANY (ARRAY['command-receipt/v1'::text, 'outbox-event/v1'::text, 'durable-work/v1'::text]))),
    CONSTRAINT history_locator_check CHECK ((account_route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT history_locator_check1 CHECK ((((state = 'pending'::text) AND (proof_barrier IS NULL)) OR ((state = 'minimized'::text) AND (proof_barrier IS NOT NULL) AND (proof_barrier = account_id)))),
    CONSTRAINT history_locator_locator_check CHECK (((octet_length(locator) >= 1) AND (octet_length(locator) <= 256))),
    CONSTRAINT history_locator_minimizer_version_check CHECK ((minimizer_version = 1)),
    CONSTRAINT history_locator_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT history_locator_roles_check CHECK (((roles >= 1) AND (roles <= 1048575))),
    CONSTRAINT history_locator_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'minimized'::text])))
);


--
-- Name: history_progress; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_progress (
    account_route integer NOT NULL,
    account_id uuid NOT NULL,
    barrier_id uuid NOT NULL,
    store_kind core.history_store_kind NOT NULL,
    partition_no integer NOT NULL,
    partition_epoch integer NOT NULL,
    artifact_type text COLLATE pg_catalog."C",
    locator bytea,
    state text DEFAULT 'pending'::text NOT NULL,
    proof text,
    coverage_gap text,
    applicable boolean DEFAULT false NOT NULL,
    CONSTRAINT history_progress_account_route_check CHECK (((account_route >= 0) AND (account_route <= 65535))),
    CONSTRAINT history_progress_artifact_type_check CHECK ((artifact_type = ANY (ARRAY['command-receipt/v1'::text, 'outbox-event/v1'::text, 'durable-work/v1'::text]))),
    CONSTRAINT history_progress_check CHECK ((barrier_id = account_id)),
    CONSTRAINT history_progress_check1 CHECK ((account_route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT history_progress_check2 CHECK (((artifact_type IS NULL) = (locator IS NULL))),
    CONSTRAINT history_progress_check3 CHECK (((state = 'pending'::text) = (proof IS NULL))),
    CONSTRAINT history_progress_coverage_gap_check CHECK ((octet_length(coverage_gap) <= 2048)),
    CONSTRAINT history_progress_locator_check CHECK (((octet_length(locator) >= 1) AND (octet_length(locator) <= 256))),
    CONSTRAINT history_progress_partition_epoch_check CHECK ((partition_epoch > 0)),
    CONSTRAINT history_progress_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT history_progress_proof_check CHECK ((proof = ANY (ARRAY['erased'::text, 'none'::text]))),
    CONSTRAINT history_progress_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'complete'::text])))
);


--
-- Name: history_receiving_proof; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_receiving_proof (
    partition_no integer NOT NULL,
    account_route integer NOT NULL,
    account_id uuid NOT NULL,
    artifact_type text NOT NULL COLLATE pg_catalog."C",
    locator bytea NOT NULL,
    barrier_version integer NOT NULL,
    barrier_at text NOT NULL,
    partition_epoch integer NOT NULL,
    role_digest bytea NOT NULL,
    CONSTRAINT history_receiving_proof_barrier_version_check CHECK ((barrier_version > 0)),
    CONSTRAINT history_receiving_proof_partition_epoch_check CHECK ((partition_epoch > 0)),
    CONSTRAINT history_receiving_proof_role_digest_check CHECK ((octet_length(role_digest) = 32))
);


--
-- Name: history_registry; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_registry (
    singleton boolean DEFAULT true NOT NULL,
    generation bigint DEFAULT 1 NOT NULL,
    digest text NOT NULL,
    gaps jsonb NOT NULL,
    CONSTRAINT history_registry_digest_check CHECK ((digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT history_registry_gaps_check CHECK (((jsonb_typeof(gaps) = 'array'::text) AND (octet_length((gaps)::text) <= 4096))),
    CONSTRAINT history_registry_generation_check CHECK ((generation > 0)),
    CONSTRAINT history_registry_singleton_check CHECK (singleton)
);


--
-- Name: history_seal; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_seal (
    partition_no integer NOT NULL,
    account_route integer NOT NULL,
    account_id uuid NOT NULL,
    barrier_id uuid,
    phase text DEFAULT 'open'::text NOT NULL,
    CONSTRAINT history_seal_account_route_check CHECK (((account_route >= 0) AND (account_route <= 65535))),
    CONSTRAINT history_seal_check CHECK ((account_route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT history_seal_check1 CHECK ((((phase = 'open'::text) AND (barrier_id IS NULL)) OR ((phase <> 'open'::text) AND (barrier_id IS NOT NULL) AND (barrier_id = account_id)))),
    CONSTRAINT history_seal_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT history_seal_phase_check CHECK ((phase = ANY (ARRAY['open'::text, 'sealed'::text, 'complete'::text])))
);


--
-- Name: history_writer_cut; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_writer_cut (
    partition_no integer NOT NULL,
    account_route integer NOT NULL,
    account_id uuid NOT NULL,
    barrier_version integer NOT NULL,
    barrier_at text NOT NULL,
    origin_id uuid NOT NULL,
    partition_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    sdk_cut text NOT NULL,
    registry_digest text NOT NULL,
    domain_generation bigint NOT NULL,
    CONSTRAINT history_writer_cut_sdk_cut_check CHECK (((octet_length(sdk_cut) >= 1) AND (octet_length(sdk_cut) <= 256)))
);


--
-- Name: history_writer_home; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_writer_home (
    partition_no integer NOT NULL,
    origin_id uuid DEFAULT gen_random_uuid() NOT NULL,
    node text NOT NULL,
    epoch integer NOT NULL,
    gap text,
    CONSTRAINT history_writer_home_gap_check CHECK (((octet_length(gap) >= 1) AND (octet_length(gap) <= 160)))
);


--
-- Name: history_writer_policy; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_writer_policy (
    singleton boolean NOT NULL,
    registry_digest text NOT NULL,
    CONSTRAINT history_writer_policy_singleton_check CHECK (singleton)
);


--
-- Name: history_writer_type; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.history_writer_type (
    producer text NOT NULL,
    kind_id bigint NOT NULL,
    variant text NOT NULL,
    approved boolean DEFAULT false NOT NULL,
    observed boolean DEFAULT false NOT NULL,
    CONSTRAINT history_writer_type_kind_id_check CHECK (((kind_id >= 0) AND (kind_id <= '4294967295'::bigint))),
    CONSTRAINT history_writer_type_producer_check CHECK ((producer ~ '^[a-z][A-Za-z0-9_.:-]{0,95}$'::text)),
    CONSTRAINT history_writer_type_variant_check CHECK ((variant = ANY (ARRAY['associated'::text, 'technical'::text, 'anonymous-report'::text])))
);


--
-- Name: identity_fx_original; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.identity_fx_original (
    original_id uuid NOT NULL,
    partition_no integer NOT NULL,
    epoch integer NOT NULL,
    "position" bigint NOT NULL,
    event_seq integer NOT NULL,
    effect text NOT NULL,
    workflow_id text NOT NULL COLLATE pg_catalog."C",
    binding jsonb NOT NULL,
    deadline bigint NOT NULL,
    allowance bigint[] NOT NULL,
    spent bigint[] NOT NULL,
    CONSTRAINT identity_fx_original_allowance_check CHECK (core.identity_original_vector_valid(allowance)),
    CONSTRAINT identity_fx_original_binding_check CHECK (((jsonb_typeof(binding) = 'object'::text) AND (octet_length((binding)::text) <= 32768))),
    CONSTRAINT identity_fx_original_check CHECK (((spent[1] <= allowance[1]) AND (spent[2] <= allowance[2]) AND (spent[3] <= allowance[3]) AND (spent[4] <= allowance[4]) AND (spent[5] <= allowance[5]) AND (spent[6] <= allowance[6]) AND (spent[7] <= allowance[7]) AND (spent[8] <= allowance[8]))),
    CONSTRAINT identity_fx_original_deadline_check CHECK (((deadline >= 1) AND (deadline <= '9007199254740991'::bigint))),
    CONSTRAINT identity_fx_original_effect_check CHECK ((effect = 'agent_verification_reversal'::text)),
    CONSTRAINT identity_fx_original_epoch_check CHECK ((epoch > 0)),
    CONSTRAINT identity_fx_original_event_seq_check CHECK (((event_seq >= 0) AND (event_seq <= 999))),
    CONSTRAINT identity_fx_original_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT identity_fx_original_position_check CHECK (("position" > 0)),
    CONSTRAINT identity_fx_original_spent_check CHECK (core.identity_original_vector_valid(spent)),
    CONSTRAINT identity_fx_original_workflow_id_check CHECK ((octet_length(workflow_id) <= 256))
);


--
-- Name: identity_fx_receiving; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.identity_fx_receiving (
    workflow_id text NOT NULL COLLATE pg_catalog."C",
    original_id uuid NOT NULL,
    binding jsonb NOT NULL,
    receiver_epoch integer NOT NULL,
    receiver_generation bigint NOT NULL,
    deadline bigint NOT NULL,
    writer_state text DEFAULT 'pending-physical-owner'::text NOT NULL,
    allowance bigint[] NOT NULL,
    spent bigint[] NOT NULL,
    CONSTRAINT identity_fx_receiving_allowance_check CHECK (core.identity_original_vector_valid(allowance)),
    CONSTRAINT identity_fx_receiving_binding_check CHECK (((jsonb_typeof(binding) = 'object'::text) AND (octet_length((binding)::text) <= 32768))),
    CONSTRAINT identity_fx_receiving_check CHECK (((spent[1] <= allowance[1]) AND (spent[2] <= allowance[2]) AND (spent[3] <= allowance[3]) AND (spent[4] <= allowance[4]) AND (spent[5] <= allowance[5]) AND (spent[6] <= allowance[6]) AND (spent[7] <= allowance[7]) AND (spent[8] <= allowance[8]))),
    CONSTRAINT identity_fx_receiving_deadline_check CHECK (((deadline >= 1) AND (deadline <= '9007199254740991'::bigint))),
    CONSTRAINT identity_fx_receiving_receiver_epoch_check CHECK ((receiver_epoch > 0)),
    CONSTRAINT identity_fx_receiving_receiver_generation_check CHECK ((receiver_generation > 0)),
    CONSTRAINT identity_fx_receiving_spent_check CHECK (core.identity_original_vector_valid(spent)),
    CONSTRAINT identity_fx_receiving_workflow_id_check CHECK ((octet_length(workflow_id) <= 256)),
    CONSTRAINT identity_fx_receiving_writer_state_check CHECK ((writer_state = 'pending-physical-owner'::text))
);


--
-- Name: identity_history_allocation; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.identity_history_allocation (
    original_id uuid NOT NULL,
    local_work bigint[] NOT NULL,
    source_work bigint[],
    library_work bigint[],
    transfer_work bigint[] NOT NULL,
    parent_work bigint[] NOT NULL,
    local_entered boolean DEFAULT false NOT NULL,
    child_entered boolean DEFAULT false NOT NULL,
    child_ended boolean DEFAULT false NOT NULL,
    next_binding jsonb,
    accounts_work bigint[],
    CONSTRAINT identity_history_allocation_accounts_work_check CHECK (((accounts_work IS NULL) OR (core.identity_original_vector_valid(accounts_work) IS TRUE))),
    CONSTRAINT identity_history_allocation_check CHECK ((parent_work = core.identity_original_sum(local_work, source_work, library_work, transfer_work, accounts_work))),
    CONSTRAINT identity_history_allocation_check1 CHECK (((NOT child_entered) OR (local_entered AND (source_work IS NOT NULL) AND (library_work IS NOT NULL)))),
    CONSTRAINT identity_history_allocation_check2 CHECK (((NOT child_ended) OR child_entered)),
    CONSTRAINT identity_history_allocation_check3 CHECK (((next_binding IS NULL) OR local_entered)),
    CONSTRAINT identity_history_allocation_library_work_check CHECK (((library_work IS NULL) OR core.identity_original_vector_valid(library_work))),
    CONSTRAINT identity_history_allocation_local_work_check CHECK (core.identity_original_vector_valid(local_work)),
    CONSTRAINT identity_history_allocation_next_binding_check CHECK (((next_binding IS NULL) OR ((jsonb_typeof(next_binding) = 'object'::text) AND (octet_length((next_binding)::text) <= 2048)))),
    CONSTRAINT identity_history_allocation_parent_work_check CHECK (core.identity_original_vector_valid(parent_work)),
    CONSTRAINT identity_history_allocation_source_work_check CHECK (((source_work IS NULL) OR core.identity_original_vector_valid(source_work))),
    CONSTRAINT identity_history_allocation_transfer_work_check CHECK (core.identity_original_vector_valid(transfer_work))
);


--
-- Name: identity_history_original; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.identity_history_original (
    original_id uuid NOT NULL,
    ordinal bigint NOT NULL,
    job_id uuid NOT NULL,
    binding jsonb NOT NULL,
    deadline bigint NOT NULL,
    allowance bigint[] NOT NULL,
    spent bigint[] NOT NULL,
    dispatched boolean DEFAULT false NOT NULL,
    advanced boolean DEFAULT false NOT NULL,
    CONSTRAINT identity_history_original_allowance_check CHECK (core.identity_original_vector_valid(allowance)),
    CONSTRAINT identity_history_original_binding_check CHECK (((jsonb_typeof(binding) = 'object'::text) AND (octet_length((binding)::text) <= 2048))),
    CONSTRAINT identity_history_original_check CHECK (((binding ->> 'job_id'::text) = (job_id)::text)),
    CONSTRAINT identity_history_original_check1 CHECK (((NOT advanced) OR dispatched)),
    CONSTRAINT identity_history_original_check2 CHECK (((spent[1] <= allowance[1]) AND (spent[2] <= allowance[2]) AND (spent[3] <= allowance[3]) AND (spent[4] <= allowance[4]) AND (spent[5] <= allowance[5]) AND (spent[6] <= allowance[6]) AND (spent[7] <= allowance[7]) AND (spent[8] <= allowance[8]))),
    CONSTRAINT identity_history_original_deadline_check CHECK (((deadline >= 1) AND (deadline <= '9007199254740991'::bigint))),
    CONSTRAINT identity_history_original_spent_check CHECK (core.identity_original_vector_valid(spent))
);


--
-- Name: identity_history_original_ordinal_seq; Type: SEQUENCE; Schema: core; Owner: -
--

ALTER TABLE core.identity_history_original ALTER COLUMN ordinal ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME core.identity_history_original_ordinal_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: local_history_work; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.local_history_work (
    job_id uuid NOT NULL,
    locator bytea NOT NULL,
    next_attempt timestamp with time zone DEFAULT now() NOT NULL,
    receiver text NOT NULL,
    selected_original_id uuid,
    partition_epoch integer,
    CONSTRAINT local_history_work_shape CHECK ((((receiver = 'account-copy'::text) AND (selected_original_id IS NOT NULL) AND (partition_epoch IS NOT NULL) AND (partition_epoch > 0) AND (((octet_length(locator) = 59) AND (substr(locator, 1, 2) = decode('0101'::text, 'hex'::text))) OR ((octet_length(locator) = 14) AND (substr(locator, 1, 2) = decode('0102'::text, 'hex'::text))))) OR (((receiver = 'semantic-link'::text) AND (selected_original_id IS NULL) AND (partition_epoch IS NULL) AND (octet_length(locator) = 14) AND (substr(locator, 1, 2) = decode('0102'::text, 'hex'::text))) OR ((receiver = 'library-resource'::text) AND (selected_original_id IS NOT NULL) AND (partition_epoch IS NOT NULL) AND (partition_epoch > 0) AND (((octet_length(locator) = 59) AND (substr(locator, 1, 2) = decode('0101'::text, 'hex'::text)) AND (get_byte(locator, 4) = 1) AND ((substr(locator, 22, 4) = decode('00000fa4'::text, 'hex'::text)) OR (substr(locator, 22, 4) = decode('00000fa5'::text, 'hex'::text)))) OR ((octet_length(locator) = 14) AND (substr(locator, 1, 2) = decode('0102'::text, 'hex'::text))))))))
);


--
-- Name: operational_work_episode; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.operational_work_episode (
    partition_no integer NOT NULL,
    route integer NOT NULL,
    owner_account_id uuid NOT NULL,
    collection_id uuid NOT NULL,
    episode_id uuid NOT NULL,
    custody_id uuid NOT NULL,
    CONSTRAINT operational_work_episode_check CHECK ((((route >= 0) AND (route <= 65535)) AND (partition_no = (route >> 4)))),
    CONSTRAINT operational_work_episode_check1 CHECK ((route = ((get_byte(uuid_send(owner_account_id), 10) * 256) + get_byte(uuid_send(owner_account_id), 11)))),
    CONSTRAINT operational_work_episode_check2 CHECK ((route = ((get_byte(uuid_send(collection_id), 10) * 256) + get_byte(uuid_send(collection_id), 11)))),
    CONSTRAINT operational_work_episode_check3 CHECK ((route = ((get_byte(uuid_send(episode_id), 10) * 256) + get_byte(uuid_send(episode_id), 11))))
);


--
-- Name: operational_work_head; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.operational_work_head (
    partition_no integer NOT NULL,
    domain text DEFAULT 'operational-work/v1'::text NOT NULL,
    epoch integer NOT NULL,
    generation bigint NOT NULL,
    "position" bigint NOT NULL,
    custody_id uuid NOT NULL,
    transaction_id uuid NOT NULL,
    workflow_id text NOT NULL COLLATE pg_catalog."C",
    request_digest bytea NOT NULL,
    deadline bigint NOT NULL,
    CONSTRAINT operational_work_head_deadline_check CHECK ((deadline > 0)),
    CONSTRAINT operational_work_head_domain_check CHECK ((domain = 'operational-work/v1'::text)),
    CONSTRAINT operational_work_head_epoch_check CHECK ((epoch > 0)),
    CONSTRAINT operational_work_head_generation_check CHECK ((generation > 0)),
    CONSTRAINT operational_work_head_position_check CHECK (("position" > 0)),
    CONSTRAINT operational_work_head_request_digest_check CHECK ((octet_length(request_digest) = 32)),
    CONSTRAINT operational_work_head_workflow_id_check CHECK ((octet_length(workflow_id) <= 256))
);


--
-- Name: operational_work_mapping; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.operational_work_mapping (
    partition_no integer DEFAULT 0 NOT NULL,
    custody_id uuid NOT NULL,
    workflow_id text NOT NULL COLLATE pg_catalog."C",
    source_partition integer NOT NULL,
    source_transaction uuid NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint,
    log_gap text DEFAULT 'operational-work-original-log-position-unavailable'::text,
    source_generation bigint NOT NULL,
    request_digest bytea NOT NULL,
    source jsonb NOT NULL,
    receiver_epoch integer NOT NULL,
    receiver_generation bigint NOT NULL,
    sdk_writer jsonb NOT NULL,
    source_domain text DEFAULT 'legacy-unpositioned'::text NOT NULL,
    CONSTRAINT operational_work_mapping_partition_no_check CHECK ((partition_no = 0)),
    CONSTRAINT operational_work_mapping_position_domain CHECK ((((source_domain = 'legacy-unpositioned'::text) AND (source_position IS NULL) AND (NOT (log_gap IS DISTINCT FROM 'operational-work-original-log-position-unavailable'::text))) OR ((source_domain = 'operational-work/v1'::text) AND (source_position IS NOT NULL) AND (source_position > 0) AND (log_gap IS NULL)))),
    CONSTRAINT operational_work_mapping_receiver_epoch_check CHECK ((receiver_epoch > 0)),
    CONSTRAINT operational_work_mapping_receiver_generation_check CHECK ((receiver_generation > 0)),
    CONSTRAINT operational_work_mapping_request_digest_check CHECK ((octet_length(request_digest) = 32)),
    CONSTRAINT operational_work_mapping_sdk_writer_check CHECK ((octet_length((sdk_writer)::text) <= 1024)),
    CONSTRAINT operational_work_mapping_source_check CHECK ((octet_length((source)::text) <= 278528)),
    CONSTRAINT operational_work_mapping_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT operational_work_mapping_source_generation_check CHECK ((source_generation > 0)),
    CONSTRAINT operational_work_mapping_source_partition_check CHECK (((source_partition >= 0) AND (source_partition <= 4095))),
    CONSTRAINT operational_work_mapping_workflow_id_check CHECK ((octet_length(workflow_id) <= 256))
);


--
-- Name: operational_work_original; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.operational_work_original (
    partition_no integer NOT NULL,
    custody_id uuid NOT NULL,
    transaction_id uuid NOT NULL,
    workflow_id text NOT NULL COLLATE pg_catalog."C",
    request_digest bytea NOT NULL,
    binding jsonb NOT NULL,
    intent jsonb NOT NULL,
    scope jsonb NOT NULL,
    operation_kind text NOT NULL,
    operation_mode text NOT NULL,
    operation_accounts jsonb NOT NULL,
    deadline bigint NOT NULL,
    source_generation bigint NOT NULL,
    source_epoch integer,
    source_position bigint,
    sealed boolean DEFAULT false NOT NULL,
    log_gap text DEFAULT 'operational-work-original-log-position-unavailable'::text,
    creation_captured boolean NOT NULL,
    sdk_writer jsonb NOT NULL,
    sdk_creator text,
    sdk_input_digest bytea NOT NULL,
    source_domain text DEFAULT 'legacy-unpositioned'::text NOT NULL,
    CONSTRAINT operational_work_original_binding_check CHECK ((octet_length((binding)::text) <= 262144)),
    CONSTRAINT operational_work_original_check CHECK (((source_epoch IS NOT NULL) = sealed)),
    CONSTRAINT operational_work_original_check1 CHECK (((NOT creation_captured) OR (sdk_creator IS NOT NULL))),
    CONSTRAINT operational_work_original_check2 CHECK ((partition_no = (((binding ->> 'route'::text))::integer >> 4))),
    CONSTRAINT operational_work_original_check3 CHECK ((operation_accounts = jsonb_build_array((binding ->> 'ownerAccountId'::text)))),
    CONSTRAINT operational_work_original_deadline_check CHECK ((deadline > 0)),
    CONSTRAINT operational_work_original_intent_check CHECK ((octet_length((intent)::text) <= 8192)),
    CONSTRAINT operational_work_original_operation_accounts_check CHECK ((jsonb_array_length(operation_accounts) = 1)),
    CONSTRAINT operational_work_original_operation_kind_check CHECK ((operation_kind = 'library.membersPreparation'::text)),
    CONSTRAINT operational_work_original_operation_mode_check CHECK ((operation_mode = 'request'::text)),
    CONSTRAINT operational_work_original_position_domain CHECK ((((source_domain = 'legacy-unpositioned'::text) AND (source_position IS NULL) AND (NOT (log_gap IS DISTINCT FROM 'operational-work-original-log-position-unavailable'::text))) OR ((source_domain = 'operational-work/v1'::text) AND (source_position IS NOT NULL) AND (source_position > 0) AND (log_gap IS NULL)))),
    CONSTRAINT operational_work_original_request_digest_check CHECK ((octet_length(request_digest) = 32)),
    CONSTRAINT operational_work_original_scope_check CHECK (((octet_length((scope)::text) <= 4096) AND ((jsonb_array_length((scope -> 'accounts'::text)) >= 1) AND (jsonb_array_length((scope -> 'accounts'::text)) <= 8)))),
    CONSTRAINT operational_work_original_sdk_creator_check CHECK ((octet_length(sdk_creator) <= 256)),
    CONSTRAINT operational_work_original_sdk_input_digest_check CHECK ((octet_length(sdk_input_digest) = 32)),
    CONSTRAINT operational_work_original_sdk_writer_check CHECK ((octet_length((sdk_writer)::text) <= 1024)),
    CONSTRAINT operational_work_original_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT operational_work_original_source_generation_check CHECK ((source_generation > 0)),
    CONSTRAINT operational_work_original_workflow_id_check CHECK ((octet_length(workflow_id) <= 256))
);


--
-- Name: operational_work_selected_continuation; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.operational_work_selected_continuation (
    partition_no integer NOT NULL,
    workflow_id text NOT NULL COLLATE pg_catalog."C",
    custody_id uuid NOT NULL,
    parent_workflow_id text CONSTRAINT operational_work_selected_continuat_parent_workflow_id_not_null NOT NULL COLLATE pg_catalog."C",
    parent_function_id integer CONSTRAINT operational_work_selected_continuat_parent_function_id_not_null NOT NULL,
    route integer NOT NULL,
    owner_account_id uuid CONSTRAINT operational_work_selected_continuatio_owner_account_id_not_null NOT NULL,
    collection_id uuid NOT NULL,
    episode_id uuid NOT NULL,
    sdk_input_digest bytea CONSTRAINT operational_work_selected_continuatio_sdk_input_digest_not_null NOT NULL,
    sdk_creator text NOT NULL,
    CONSTRAINT operational_work_selected_continuation_sdk_creator_check CHECK ((octet_length(sdk_creator) <= 256)),
    CONSTRAINT operational_work_selected_continuation_sdk_input_digest_check CHECK ((octet_length(sdk_input_digest) = 32)),
    CONSTRAINT operational_work_selected_continuation_workflow_id_check CHECK ((octet_length(workflow_id) <= 256))
);


--
-- Name: operational_work_selection; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.operational_work_selection (
    partition_no integer NOT NULL,
    workflow_id text NOT NULL COLLATE pg_catalog."C",
    function_id integer NOT NULL,
    custody_id uuid NOT NULL,
    route integer NOT NULL,
    owner_account_id uuid NOT NULL,
    collection_id uuid NOT NULL,
    episode_id uuid NOT NULL,
    attempt_generation bigint NOT NULL,
    restore_generation uuid NOT NULL,
    deadline bigint NOT NULL,
    original_digest bytea NOT NULL,
    selected_tuple jsonb NOT NULL,
    result jsonb,
    CONSTRAINT operational_work_selection_attempt_generation_check CHECK ((attempt_generation > 0)),
    CONSTRAINT operational_work_selection_check CHECK ((((route >= 0) AND (route <= 65535)) AND (partition_no = (route >> 4)))),
    CONSTRAINT operational_work_selection_deadline_check CHECK ((deadline > 0)),
    CONSTRAINT operational_work_selection_function_id_check CHECK (((function_id >= 0) AND (function_id <= 63))),
    CONSTRAINT operational_work_selection_original_digest_check CHECK ((octet_length(original_digest) = 32)),
    CONSTRAINT operational_work_selection_result_check CHECK (((result IS NULL) OR ((octet_length((result)::text) <= 4096) AND ((result ->> 'kind'::text) = ANY (ARRAY['complete'::text, 'continue'::text, 'failure'::text, 'obsolete'::text]))))),
    CONSTRAINT operational_work_selection_selected_tuple_check CHECK ((octet_length((selected_tuple)::text) <= 2097152)),
    CONSTRAINT operational_work_selection_workflow_id_check CHECK ((octet_length(workflow_id) <= 256))
);


--
-- Name: outbox; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.outbox (
    partition_no integer NOT NULL,
    "position" bigint NOT NULL,
    event_seq integer NOT NULL,
    event_count integer NOT NULL,
    epoch integer NOT NULL,
    id uuid NOT NULL,
    type text NOT NULL,
    subject text,
    data jsonb NOT NULL,
    recorded_at timestamp with time zone DEFAULT now() NOT NULL,
    payload_state text DEFAULT 'present'::text NOT NULL,
    history_roles integer,
    CONSTRAINT outbox_check CHECK (((event_seq >= 0) AND (event_seq < event_count))),
    CONSTRAINT outbox_event_count_check CHECK ((event_count > 0)),
    CONSTRAINT outbox_minimized_payload CHECK (((payload_state <> 'minimized'::text) OR ((data = '{}'::jsonb) AND (subject IS NULL)))),
    CONSTRAINT outbox_payload_state_check CHECK ((payload_state = ANY (ARRAY['present'::text, 'minimized'::text]))),
    CONSTRAINT outbox_position_check CHECK (("position" > 0))
);


--
-- Name: partition; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.partition (
    partition_no integer NOT NULL,
    node text NOT NULL,
    write_state text DEFAULT 'active'::text NOT NULL,
    moved_to text,
    epoch integer DEFAULT 1 NOT NULL,
    "position" bigint DEFAULT 0 NOT NULL,
    relay_head_xid xid8,
    CONSTRAINT partition_check CHECK (((write_state = 'moved'::text) = (moved_to IS NOT NULL))),
    CONSTRAINT partition_epoch_check CHECK ((epoch > 0)),
    CONSTRAINT partition_partition_no_check CHECK ((partition_no >= 0)),
    CONSTRAINT partition_position_check CHECK (("position" >= 0)),
    CONSTRAINT partition_write_state_check CHECK ((write_state = ANY (ARRAY['active'::text, 'fenced'::text, 'moved'::text])))
);


--
-- Name: partition_coverage; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.partition_coverage (
    singleton boolean DEFAULT true NOT NULL,
    generation uuid DEFAULT gen_random_uuid() NOT NULL,
    ready boolean DEFAULT false NOT NULL,
    CONSTRAINT partition_coverage_singleton_check CHECK (singleton)
);


--
-- Name: partition_coverage_node; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.partition_coverage_node (
    node_key bytea NOT NULL,
    node text COLLATE pg_catalog."C",
    active_count integer NOT NULL,
    CONSTRAINT partition_coverage_node_active_count_check CHECK (((active_count >= 0) AND (active_count <= 4096)))
);


--
-- Name: preference_history_job; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.preference_history_job (
    job_id uuid NOT NULL,
    partition_no integer NOT NULL,
    account_route integer NOT NULL,
    account_id uuid NOT NULL,
    barrier_id uuid NOT NULL,
    state text DEFAULT 'pending'::text NOT NULL,
    cursor bytea,
    scan_partition integer DEFAULT 0 NOT NULL,
    scan_type text COLLATE pg_catalog."C",
    scan_locator bytea,
    phase text DEFAULT 'scan'::text NOT NULL,
    applicable boolean DEFAULT false NOT NULL,
    next_run timestamp with time zone DEFAULT now() NOT NULL,
    gap text,
    barrier_version integer,
    barrier_at text,
    registry_digest text,
    verify_partition integer DEFAULT 0 NOT NULL,
    registry_generation bigint DEFAULT 0 NOT NULL,
    deferred_original uuid,
    verify_generation bigint,
    acknowledged_at timestamp with time zone,
    CONSTRAINT history_job_cursor CHECK (((scan_type IS NULL) = (scan_locator IS NULL))),
    CONSTRAINT preference_history_job_check CHECK ((barrier_id = account_id)),
    CONSTRAINT preference_history_job_check1 CHECK ((partition_no = (account_route >> 4))),
    CONSTRAINT preference_history_job_cursor_check CHECK (((octet_length(cursor) >= 1) AND (octet_length(cursor) <= 256))),
    CONSTRAINT preference_history_job_gap_check CHECK ((octet_length(gap) <= 2048)),
    CONSTRAINT preference_history_job_phase_check CHECK ((phase = ANY (ARRAY['scan'::text, 'verify'::text, 'pending'::text, 'complete'::text]))),
    CONSTRAINT preference_history_job_scan_locator_check CHECK (((octet_length(scan_locator) >= 1) AND (octet_length(scan_locator) <= 256))),
    CONSTRAINT preference_history_job_scan_partition_check CHECK (((scan_partition >= 0) AND (scan_partition <= 4096))),
    CONSTRAINT preference_history_job_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'covered-pending'::text]))),
    CONSTRAINT preference_history_job_verify_partition_check CHECK (((verify_partition >= 0) AND (verify_partition <= 4096)))
);


--
-- Name: publication_authority_epoch; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.publication_authority_epoch (
    home_no integer NOT NULL,
    generation uuid DEFAULT gen_random_uuid() NOT NULL,
    epoch bigint DEFAULT 0 NOT NULL,
    writer_xid xid8,
    CONSTRAINT publication_authority_epoch_epoch_check CHECK ((epoch >= 0)),
    CONSTRAINT publication_authority_epoch_home_no_check CHECK (((home_no >= 0) AND (home_no <= 4095)))
);


--
-- Name: publisher_operation; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.publisher_operation (
    partition_no integer NOT NULL,
    original_key text NOT NULL,
    input_digest text NOT NULL,
    result_digest text,
    result_bytes bytea,
    epoch integer,
    "position" bigint,
    transaction_id uuid,
    retain_until timestamp with time zone NOT NULL,
    CONSTRAINT publisher_operation_check CHECK ((((transaction_id IS NULL) AND (epoch IS NULL) AND ("position" IS NULL) AND (result_digest IS NULL) AND (result_bytes IS NULL)) OR ((transaction_id IS NOT NULL) AND (epoch IS NOT NULL) AND ("position" IS NOT NULL) AND (result_digest IS NOT NULL)))),
    CONSTRAINT publisher_operation_epoch_check CHECK ((epoch > 0)),
    CONSTRAINT publisher_operation_input_digest_check CHECK ((input_digest ~ '^sha256:[a-f0-9]{64}$'::text)),
    CONSTRAINT publisher_operation_original_key_check CHECK ((original_key ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT publisher_operation_partition_no_check CHECK ((partition_no = 0)),
    CONSTRAINT publisher_operation_position_check CHECK (("position" > 0)),
    CONSTRAINT publisher_operation_result_bytes_check CHECK ((octet_length(result_bytes) <= 65536)),
    CONSTRAINT publisher_operation_result_digest_check CHECK ((result_digest ~ '^sha256:[a-f0-9]{64}$'::text))
);


--
-- Name: receipt; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.receipt (
    partition_no integer NOT NULL,
    principal_id uuid CONSTRAINT receipt_actor_account_id_not_null NOT NULL,
    command_kind text NOT NULL,
    idempotency_key text NOT NULL,
    request_digest bytea NOT NULL,
    epoch integer NOT NULL,
    "position" bigint NOT NULL,
    transaction_id uuid NOT NULL,
    response jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    principal_kind text NOT NULL,
    actor_account_id uuid GENERATED ALWAYS AS (
CASE
    WHEN (principal_kind = 'account'::text) THEN principal_id
    ELSE NULL::uuid
END) STORED,
    payload_state text DEFAULT 'present'::text NOT NULL,
    history_kind_id bigint,
    history_roles integer,
    CONSTRAINT receipt_anonymous_key_check CHECK (((principal_kind <> 'anonymous'::text) OR (idempotency_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'::text) OR (idempotency_key ~ '^rk1\.(0|[1-9][0-9]{0,2})\.[A-Za-z0-9_-]{43}$'::text))),
    CONSTRAINT receipt_epoch_check CHECK ((epoch > 0)),
    CONSTRAINT receipt_idempotency_key_check CHECK (((char_length(idempotency_key) >= 1) AND (char_length(idempotency_key) <= 255))),
    CONSTRAINT receipt_minimized_response CHECK (((payload_state <> 'minimized'::text) OR (response = 'null'::jsonb))),
    CONSTRAINT receipt_payload_state_check CHECK ((payload_state = ANY (ARRAY['present'::text, 'minimized'::text]))),
    CONSTRAINT receipt_position_check CHECK (("position" >= 0)),
    CONSTRAINT receipt_principal_check CHECK ((((principal_kind = 'account'::text) AND (principal_id <> '00000000-0000-0000-0000-000000000000'::uuid)) OR ((principal_kind = 'anonymous'::text) AND (principal_id = '00000000-0000-0000-0000-000000000000'::uuid)))),
    CONSTRAINT receipt_request_digest_check CHECK ((octet_length(request_digest) = 32))
);


--
-- Name: record_history_locator; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.record_history_locator (
    source_key text NOT NULL COLLATE pg_catalog."C",
    partition_no integer NOT NULL,
    artifact_type text NOT NULL COLLATE pg_catalog."C",
    locator bytea NOT NULL,
    original_transaction uuid NOT NULL,
    original_position bigint,
    producer_version integer NOT NULL,
    coverage text DEFAULT 'partial'::text NOT NULL,
    state text DEFAULT 'pending'::text NOT NULL,
    next_attempt timestamp with time zone DEFAULT now() NOT NULL,
    gap text,
    CONSTRAINT record_history_locator_artifact_type_check CHECK ((artifact_type = ANY (ARRAY['command-receipt/v1'::text, 'outbox-event/v1'::text, 'durable-work/v1'::text]))),
    CONSTRAINT record_history_locator_coverage_check CHECK ((coverage = 'partial'::text)),
    CONSTRAINT record_history_locator_gap_check CHECK ((octet_length(gap) <= 256)),
    CONSTRAINT record_history_locator_locator_check CHECK (((octet_length(locator) >= 1) AND (octet_length(locator) <= 256))),
    CONSTRAINT record_history_locator_original_position_check CHECK ((original_position >= 0)),
    CONSTRAINT record_history_locator_producer_version_check CHECK ((producer_version = 1)),
    CONSTRAINT record_history_locator_source_key_check CHECK (((octet_length(source_key) >= 1) AND (octet_length(source_key) <= 256))),
    CONSTRAINT record_history_locator_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'minimized'::text])))
);


--
-- Name: record_history_purge; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.record_history_purge (
    source_key text NOT NULL COLLATE pg_catalog."C",
    deletion_generation uuid NOT NULL,
    partition_no integer NOT NULL,
    subject_id uuid,
    candidate_id uuid,
    revision integer,
    document_id uuid,
    gap text DEFAULT 'record-original-producer-coverage-unsealed'::text NOT NULL,
    next_run timestamp with time zone DEFAULT now() NOT NULL,
    reference_kind text DEFAULT 'contribution'::text NOT NULL,
    resource_id uuid,
    set_frontier bytea,
    set_inventory_sealed boolean DEFAULT false NOT NULL,
    native_set_frontier text,
    native_set_index_complete boolean DEFAULT false NOT NULL,
    CONSTRAINT record_history_purge_gap_check CHECK ((octet_length(gap) <= 256)),
    CONSTRAINT record_history_purge_reference CHECK ((((reference_kind = 'contribution'::text) AND (resource_id IS NULL) AND (subject_id IS NOT NULL) AND (candidate_id IS NOT NULL) AND (revision IS NOT NULL) AND (revision > 0)) OR ((reference_kind = ANY (ARRAY['context'::text, 'zone'::text])) AND (resource_id IS NOT NULL) AND (subject_id IS NULL) AND (candidate_id IS NULL) AND (revision IS NULL) AND (document_id IS NULL)))),
    CONSTRAINT record_history_purge_reference_kind_check CHECK ((reference_kind = ANY (ARRAY['contribution'::text, 'context'::text, 'zone'::text]))),
    CONSTRAINT record_history_purge_revision_check CHECK ((revision > 0)),
    CONSTRAINT record_history_purge_set_frontier_check CHECK (((set_frontier IS NULL) OR ((octet_length(set_frontier) >= 1) AND (octet_length(set_frontier) <= 256))))
);


--
-- Name: record_history_purge_set; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.record_history_purge_set (
    source_key text NOT NULL COLLATE pg_catalog."C",
    deletion_generation uuid NOT NULL,
    source_partition integer NOT NULL,
    original_transaction uuid NOT NULL,
    set_incarnation uuid NOT NULL,
    member_count integer NOT NULL,
    next_attempt timestamp with time zone DEFAULT now() NOT NULL,
    snapshot_digest text NOT NULL,
    CONSTRAINT record_history_purge_set_member_count_check CHECK (((member_count >= 0) AND (member_count <= 512))),
    CONSTRAINT record_history_purge_set_snapshot_digest_check CHECK ((snapshot_digest <> ''::text))
);


--
-- Name: record_history_source_set; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.record_history_source_set (
    source_partition integer NOT NULL,
    original_transaction uuid NOT NULL,
    set_incarnation uuid NOT NULL,
    original_position bigint,
    member_count integer,
    producer_version integer NOT NULL,
    snapshot_digest text,
    metadata_state text NOT NULL,
    CONSTRAINT record_history_source_set_check CHECK ((((metadata_state = 'building'::text) AND (snapshot_digest IS NULL) AND (member_count IS NULL)) OR ((metadata_state = 'native-snapshot'::text) AND (snapshot_digest IS NOT NULL) AND (member_count IS NOT NULL)))),
    CONSTRAINT record_history_source_set_member_count_check CHECK (((member_count >= 0) AND (member_count <= 512))),
    CONSTRAINT record_history_source_set_original_position_check CHECK ((original_position >= 0)),
    CONSTRAINT record_history_source_set_producer_version_check CHECK ((producer_version = 1)),
    CONSTRAINT record_history_source_set_snapshot_digest_check CHECK ((snapshot_digest <> ''::text))
);


--
-- Name: record_history_source_set_copy; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.record_history_source_set_copy (
    source_partition integer NOT NULL,
    partition_no integer NOT NULL,
    artifact_type text NOT NULL COLLATE pg_catalog."C",
    locator bytea NOT NULL,
    original_transaction uuid NOT NULL,
    set_incarnation uuid NOT NULL,
    original_position bigint,
    producer_version integer NOT NULL,
    state text DEFAULT 'pending'::text NOT NULL,
    next_attempt timestamp with time zone DEFAULT now() NOT NULL,
    gap text,
    CONSTRAINT record_history_source_set_copy_artifact_type_check CHECK ((artifact_type = ANY (ARRAY['command-receipt/v1'::text, 'outbox-event/v1'::text, 'durable-work/v1'::text]))),
    CONSTRAINT record_history_source_set_copy_gap_check CHECK ((octet_length(gap) <= 256)),
    CONSTRAINT record_history_source_set_copy_locator_check CHECK (((octet_length(locator) >= 1) AND (octet_length(locator) <= 256))),
    CONSTRAINT record_history_source_set_copy_original_position_check CHECK ((original_position >= 0)),
    CONSTRAINT record_history_source_set_copy_producer_version_check CHECK ((producer_version = 1)),
    CONSTRAINT record_history_source_set_copy_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'minimized'::text])))
);


--
-- Name: relay_checkpoint_reset; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.relay_checkpoint_reset (
    singleton boolean NOT NULL,
    revision xid8 NOT NULL,
    CONSTRAINT relay_checkpoint_reset_singleton_check CHECK (singleton)
);


--
-- Name: subject_retention_domain; Type: TABLE; Schema: core; Owner: -
--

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
    CONSTRAINT subject_retention_domain_singleton_check CHECK (singleton)
);


--
-- Name: subject_retention_page_v1; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.subject_retention_page_v1 (
    birth bigint NOT NULL,
    first_home integer NOT NULL,
    end_home integer NOT NULL,
    cuts jsonb NOT NULL,
    CONSTRAINT subject_retention_page_v1_check CHECK (((end_home <= 4096) AND (((end_home - first_home) >= 1) AND ((end_home - first_home) <= 32)))),
    CONSTRAINT subject_retention_page_v1_check1 CHECK (((jsonb_typeof(cuts) = 'array'::text) AND (jsonb_array_length(cuts) = (end_home - first_home)))),
    CONSTRAINT subject_retention_page_v1_first_home_check CHECK (((first_home >= 0) AND (first_home <= 4095)))
);


--
-- Name: subject_subscription_key_v1; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.subject_subscription_key_v1 (
    input_key text NOT NULL COLLATE pg_catalog."C",
    birth bigint NOT NULL,
    CONSTRAINT subject_subscription_key_v1_input_key_check CHECK (((octet_length(input_key) >= 1) AND (octet_length(input_key) <= 2048)))
);


--
-- Name: subject_subscription_v1; Type: TABLE; Schema: core; Owner: -
--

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
    CONSTRAINT subject_subscription_v1_incarnation_check CHECK (((octet_length(incarnation) >= 1) AND (octet_length(incarnation) <= 255))),
    CONSTRAINT subject_subscription_v1_key_count_check CHECK (((key_count >= 1) AND (key_count <= 64))),
    CONSTRAINT subject_subscription_v1_meaning_check CHECK (((octet_length(meaning) >= 1) AND (octet_length(meaning) <= 128))),
    CONSTRAINT subject_subscription_v1_physical_target_check CHECK (((octet_length(physical_target) >= 1) AND (octet_length(physical_target) <= 255)))
);


--
-- Name: trash_order; Type: SEQUENCE; Schema: core; Owner: -
--

CREATE SEQUENCE core.trash_order
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: trash_item; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.trash_item (
    listed_at bigint DEFAULT nextval('core.trash_order'::regclass) NOT NULL,
    route integer NOT NULL,
    owner_id uuid NOT NULL,
    kind text NOT NULL,
    resource_id text NOT NULL,
    parent_id text,
    deleted_at timestamp with time zone NOT NULL,
    deletion_id uuid NOT NULL,
    restore_until timestamp with time zone NOT NULL,
    cleared_at timestamp with time zone,
    ticket uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT trash_item_kind_check CHECK ((kind ~ '^[a-z][a-z0-9_]{0,63}$'::text)),
    CONSTRAINT trash_item_parent_id_check CHECK (((octet_length(parent_id) >= 1) AND (octet_length(parent_id) <= 512))),
    CONSTRAINT trash_item_resource_id_check CHECK (((octet_length(resource_id) >= 1) AND (octet_length(resource_id) <= 512))),
    CONSTRAINT trash_item_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: trash_recovery; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.trash_recovery (
    route integer NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    ticket uuid NOT NULL,
    kind text NOT NULL,
    resource_id text NOT NULL,
    deletion_id uuid NOT NULL,
    reason text NOT NULL,
    recorded_at timestamp with time zone NOT NULL,
    CONSTRAINT trash_recovery_reason_check CHECK (((length(reason) >= 1) AND (length(reason) <= 512)))
);


--
-- Name: work_history_coordinate; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.work_history_coordinate (
    workflow_id text NOT NULL COLLATE pg_catalog."C",
    account_key bytea NOT NULL,
    CONSTRAINT work_history_coordinate_workflow_id_check CHECK ((octet_length(workflow_id) <= 256))
);


--
-- Name: work_history_installation; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.work_history_installation (
    singleton boolean DEFAULT true NOT NULL,
    installation uuid NOT NULL,
    restore_generation uuid NOT NULL,
    source_origin boolean NOT NULL,
    gap text,
    CONSTRAINT work_history_installation_singleton_check CHECK (singleton)
);


--
-- Name: work_history_original; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.work_history_original (
    partition_no integer NOT NULL,
    work_id uuid NOT NULL,
    actual bytea NOT NULL,
    source_partition integer NOT NULL,
    source_transaction uuid NOT NULL,
    request_digest bytea NOT NULL,
    scope_digest bytea NOT NULL,
    CONSTRAINT work_history_original_check CHECK (((partition_no = 0) OR (partition_no = source_partition)))
);


--
-- Name: work_history_sdk; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.work_history_sdk (
    actual bytea NOT NULL,
    descriptor bytea NOT NULL,
    input_digest bytea NOT NULL,
    kind text NOT NULL,
    work_id uuid,
    source_partition integer,
    source_transaction uuid,
    request_digest bytea,
    scope_digest bytea,
    CONSTRAINT work_history_sdk_actual_check CHECK ((octet_length(actual) = 32)),
    CONSTRAINT work_history_sdk_check CHECK (((kind = 'scoped'::text) = ((work_id IS NOT NULL) AND (source_partition IS NOT NULL) AND (source_transaction IS NOT NULL) AND (request_digest IS NOT NULL) AND (scope_digest IS NOT NULL)))),
    CONSTRAINT work_history_sdk_descriptor_check CHECK ((octet_length(descriptor) = 32)),
    CONSTRAINT work_history_sdk_input_digest_check CHECK ((octet_length(input_digest) = 32)),
    CONSTRAINT work_history_sdk_kind_check CHECK ((kind = ANY (ARRAY['scoped'::text, 'coordinate'::text, 'job'::text, 'unbound'::text])))
);


--
-- Name: work_history_unreceived; Type: TABLE; Schema: core; Owner: -
--

CREATE TABLE core.work_history_unreceived (
    partition_no integer NOT NULL,
    account_key bytea NOT NULL,
    work_id uuid NOT NULL
);


--
-- Name: write_basis; Type: TABLE; Schema: editorial; Owner: -
--

CREATE TABLE editorial.write_basis (
    partition_no integer NOT NULL,
    transaction_id uuid NOT NULL,
    epoch integer NOT NULL,
    "position" bigint NOT NULL,
    principal_id uuid CONSTRAINT write_basis_actor_account_id_not_null NOT NULL,
    client_id text,
    requested_by text,
    recorded_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    principal_kind text NOT NULL,
    actor_account_id uuid GENERATED ALWAYS AS (
CASE
    WHEN (principal_kind = 'account'::text) THEN principal_id
    ELSE NULL::uuid
END) STORED,
    CONSTRAINT write_basis_epoch_check CHECK ((epoch > 0)),
    CONSTRAINT write_basis_position_check CHECK (("position" > 0)),
    CONSTRAINT write_basis_principal_check CHECK ((((principal_kind = 'account'::text) AND (principal_id <> '00000000-0000-0000-0000-000000000000'::uuid) AND (client_id IS NOT NULL)) OR ((principal_kind = 'anonymous'::text) AND (principal_id = '00000000-0000-0000-0000-000000000000'::uuid) AND (client_id IS NULL) AND (requested_by IS NULL))))
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version character varying NOT NULL
);


--
-- Name: agent_identity_history_copy agent_identity_history_copy_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_history_copy
    ADD CONSTRAINT agent_identity_history_copy_pkey PRIMARY KEY (partition_no, source_route, source_account_id, source_direction, source_receipt_id, artifact_type, locator);


--
-- Name: agent_identity_inventory agent_identity_inventory_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_inventory
    ADD CONSTRAINT agent_identity_inventory_pkey PRIMARY KEY (partition_no, source_route, source_account_id, source_direction, source_receipt_id);


--
-- Name: agent_identity_recovery_inventory agent_identity_recovery_inventory_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_recovery_inventory
    ADD CONSTRAINT agent_identity_recovery_inventory_pkey PRIMARY KEY (partition_no, source_route, source_account_id, source_direction, source_receipt_id);


--
-- Name: agent_identity_sdk_obligation agent_identity_sdk_obligation_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_sdk_obligation
    ADD CONSTRAINT agent_identity_sdk_obligation_pkey PRIMARY KEY (partition_no, source_route, source_account_id, source_direction, source_receipt_id);


--
-- Name: agent_identity_work agent_identity_work_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_work
    ADD CONSTRAINT agent_identity_work_pkey PRIMARY KEY (custody_id);


--
-- Name: agent_identity_work_source agent_identity_work_source_custody_id_key; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_work_source
    ADD CONSTRAINT agent_identity_work_source_custody_id_key UNIQUE (custody_id);


--
-- Name: agent_identity_work agent_identity_work_source_key_key; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_work
    ADD CONSTRAINT agent_identity_work_source_key_key UNIQUE (source_key);


--
-- Name: agent_identity_work_source agent_identity_work_source_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_work_source
    ADD CONSTRAINT agent_identity_work_source_pkey PRIMARY KEY (partition_no, source_key);


--
-- Name: agent_identity_work agent_identity_work_workflow_id_key; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_work
    ADD CONSTRAINT agent_identity_work_workflow_id_key UNIQUE (workflow_id);


--
-- Name: consumer_checkpoint consumer_checkpoint_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.consumer_checkpoint
    ADD CONSTRAINT consumer_checkpoint_pkey PRIMARY KEY (partition_no, consumer);


--
-- Name: consumer_lag consumer_lag_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.consumer_lag
    ADD CONSTRAINT consumer_lag_pkey PRIMARY KEY (consumer);


--
-- Name: history_event_consumer history_event_consumer_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_event_consumer
    ADD CONSTRAINT history_event_consumer_pkey PRIMARY KEY (partition_no, "position", event_seq, consumer);


--
-- Name: history_event_consumer history_event_consumer_workflow_id_key; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_event_consumer
    ADD CONSTRAINT history_event_consumer_workflow_id_key UNIQUE (workflow_id);


--
-- Name: history_family_coverage history_family_coverage_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_family_coverage
    ADD CONSTRAINT history_family_coverage_pkey PRIMARY KEY (family, account_route, account_id);


--
-- Name: history_family_definition history_family_definition_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_family_definition
    ADD CONSTRAINT history_family_definition_pkey PRIMARY KEY (family);


--
-- Name: history_family_domain history_family_domain_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_family_domain
    ADD CONSTRAINT history_family_domain_pkey PRIMARY KEY (singleton);


--
-- Name: history_family_enrollment history_family_enrollment_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_family_enrollment
    ADD CONSTRAINT history_family_enrollment_pkey PRIMARY KEY (family, account_route, account_id, partition_no, artifact_type, producer);


--
-- Name: history_family_fence history_family_fence_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_family_fence
    ADD CONSTRAINT history_family_fence_pkey PRIMARY KEY (account_route, account_id);


--
-- Name: history_family_watch history_family_watch_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_family_watch
    ADD CONSTRAINT history_family_watch_pkey PRIMARY KEY (partition_no, artifact_type, locator);


--
-- Name: history_locator history_locator_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_locator
    ADD CONSTRAINT history_locator_pkey PRIMARY KEY (partition_no, account_route, account_id, artifact_type, locator);


--
-- Name: history_progress history_progress_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_progress
    ADD CONSTRAINT history_progress_pkey PRIMARY KEY (account_route, account_id, barrier_id, store_kind, partition_no);


--
-- Name: history_receiving_proof history_receiving_proof_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_receiving_proof
    ADD CONSTRAINT history_receiving_proof_pkey PRIMARY KEY (partition_no, account_route, account_id, artifact_type, locator, partition_epoch);


--
-- Name: history_registry history_registry_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_registry
    ADD CONSTRAINT history_registry_pkey PRIMARY KEY (singleton);


--
-- Name: history_seal history_seal_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_seal
    ADD CONSTRAINT history_seal_pkey PRIMARY KEY (partition_no, account_route, account_id);


--
-- Name: history_work history_work_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_work
    ADD CONSTRAINT history_work_pkey PRIMARY KEY (partition_no, work_id);


--
-- Name: history_writer_cut history_writer_cut_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_writer_cut
    ADD CONSTRAINT history_writer_cut_pkey PRIMARY KEY (partition_no, account_route, account_id);


--
-- Name: history_writer_home history_writer_home_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_writer_home
    ADD CONSTRAINT history_writer_home_pkey PRIMARY KEY (partition_no);


--
-- Name: history_writer_policy history_writer_policy_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_writer_policy
    ADD CONSTRAINT history_writer_policy_pkey PRIMARY KEY (singleton);


--
-- Name: history_writer_type history_writer_type_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_writer_type
    ADD CONSTRAINT history_writer_type_pkey PRIMARY KEY (producer, kind_id, variant);


--
-- Name: identity_fx_original identity_fx_original_partition_no_epoch_position_event_seq__key; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.identity_fx_original
    ADD CONSTRAINT identity_fx_original_partition_no_epoch_position_event_seq__key UNIQUE (partition_no, epoch, "position", event_seq, effect);


--
-- Name: identity_fx_original identity_fx_original_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.identity_fx_original
    ADD CONSTRAINT identity_fx_original_pkey PRIMARY KEY (original_id);


--
-- Name: identity_fx_original identity_fx_original_workflow_id_key; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.identity_fx_original
    ADD CONSTRAINT identity_fx_original_workflow_id_key UNIQUE (workflow_id);


--
-- Name: identity_fx_receiving identity_fx_receiving_original_id_key; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.identity_fx_receiving
    ADD CONSTRAINT identity_fx_receiving_original_id_key UNIQUE (original_id);


--
-- Name: identity_fx_receiving identity_fx_receiving_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.identity_fx_receiving
    ADD CONSTRAINT identity_fx_receiving_pkey PRIMARY KEY (workflow_id);


--
-- Name: identity_history_allocation identity_history_allocation_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.identity_history_allocation
    ADD CONSTRAINT identity_history_allocation_pkey PRIMARY KEY (original_id);


--
-- Name: identity_history_original identity_history_original_ordinal_key; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.identity_history_original
    ADD CONSTRAINT identity_history_original_ordinal_key UNIQUE (ordinal);


--
-- Name: identity_history_original identity_history_original_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.identity_history_original
    ADD CONSTRAINT identity_history_original_pkey PRIMARY KEY (original_id);


--
-- Name: local_history_work local_history_work_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.local_history_work
    ADD CONSTRAINT local_history_work_pkey PRIMARY KEY (job_id, locator);


--
-- Name: operational_work_episode operational_work_episode_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_episode
    ADD CONSTRAINT operational_work_episode_pkey PRIMARY KEY (partition_no, route, owner_account_id, collection_id, episode_id);


--
-- Name: operational_work_head operational_work_head_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_head
    ADD CONSTRAINT operational_work_head_pkey PRIMARY KEY (partition_no);


--
-- Name: operational_work_mapping operational_work_mapping_partition_no_workflow_id_key; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_mapping
    ADD CONSTRAINT operational_work_mapping_partition_no_workflow_id_key UNIQUE (partition_no, workflow_id);


--
-- Name: operational_work_mapping operational_work_mapping_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_mapping
    ADD CONSTRAINT operational_work_mapping_pkey PRIMARY KEY (partition_no, custody_id);


--
-- Name: operational_work_original operational_work_original_partition_no_source_epoch_source__key; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_original
    ADD CONSTRAINT operational_work_original_partition_no_source_epoch_source__key UNIQUE (partition_no, source_epoch, source_position);


--
-- Name: operational_work_original operational_work_original_partition_no_transaction_id_key; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_original
    ADD CONSTRAINT operational_work_original_partition_no_transaction_id_key UNIQUE (partition_no, transaction_id);


--
-- Name: operational_work_original operational_work_original_partition_no_workflow_id_key; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_original
    ADD CONSTRAINT operational_work_original_partition_no_workflow_id_key UNIQUE (partition_no, workflow_id);


--
-- Name: operational_work_original operational_work_original_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_original
    ADD CONSTRAINT operational_work_original_pkey PRIMARY KEY (partition_no, custody_id);


--
-- Name: operational_work_selected_continuation operational_work_selected_continuation_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_selected_continuation
    ADD CONSTRAINT operational_work_selected_continuation_pkey PRIMARY KEY (partition_no, workflow_id);


--
-- Name: operational_work_selection operational_work_selection_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_selection
    ADD CONSTRAINT operational_work_selection_pkey PRIMARY KEY (partition_no, workflow_id, function_id);


--
-- Name: outbox outbox_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.outbox
    ADD CONSTRAINT outbox_pkey PRIMARY KEY (partition_no, "position", event_seq);


--
-- Name: partition_coverage_node partition_coverage_node_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.partition_coverage_node
    ADD CONSTRAINT partition_coverage_node_pkey PRIMARY KEY (node_key);


--
-- Name: partition_coverage partition_coverage_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.partition_coverage
    ADD CONSTRAINT partition_coverage_pkey PRIMARY KEY (singleton);


--
-- Name: partition partition_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.partition
    ADD CONSTRAINT partition_pkey PRIMARY KEY (partition_no);


--
-- Name: preference_history_job preference_history_job_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.preference_history_job
    ADD CONSTRAINT preference_history_job_pkey PRIMARY KEY (job_id);


--
-- Name: publication_authority_epoch publication_authority_epoch_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.publication_authority_epoch
    ADD CONSTRAINT publication_authority_epoch_pkey PRIMARY KEY (home_no);


--
-- Name: publisher_operation publisher_operation_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.publisher_operation
    ADD CONSTRAINT publisher_operation_pkey PRIMARY KEY (partition_no, original_key);


--
-- Name: receipt receipt_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.receipt
    ADD CONSTRAINT receipt_pkey PRIMARY KEY (partition_no, principal_kind, principal_id, command_kind, idempotency_key);


--
-- Name: record_history_locator record_history_locator_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.record_history_locator
    ADD CONSTRAINT record_history_locator_pkey PRIMARY KEY (source_key, partition_no, artifact_type, locator);


--
-- Name: record_history_purge record_history_purge_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.record_history_purge
    ADD CONSTRAINT record_history_purge_pkey PRIMARY KEY (source_key, deletion_generation);


--
-- Name: record_history_purge_set record_history_purge_set_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.record_history_purge_set
    ADD CONSTRAINT record_history_purge_set_pkey PRIMARY KEY (source_key, deletion_generation, source_partition, original_transaction);


--
-- Name: record_history_source_set_copy record_history_source_set_copy_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.record_history_source_set_copy
    ADD CONSTRAINT record_history_source_set_copy_pkey PRIMARY KEY (partition_no, artifact_type, locator);


--
-- Name: record_history_source_set record_history_source_set_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.record_history_source_set
    ADD CONSTRAINT record_history_source_set_pkey PRIMARY KEY (source_partition, original_transaction);


--
-- Name: relay_checkpoint_reset relay_checkpoint_reset_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.relay_checkpoint_reset
    ADD CONSTRAINT relay_checkpoint_reset_pkey PRIMARY KEY (singleton);


--
-- Name: subject_cleanup_v1 subject_cleanup_v1_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.subject_cleanup_v1
    ADD CONSTRAINT subject_cleanup_v1_pkey PRIMARY KEY (home);


--
-- Name: subject_retention_domain subject_retention_domain_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.subject_retention_domain
    ADD CONSTRAINT subject_retention_domain_pkey PRIMARY KEY (singleton);


--
-- Name: subject_retention_page_v1 subject_retention_page_v1_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.subject_retention_page_v1
    ADD CONSTRAINT subject_retention_page_v1_pkey PRIMARY KEY (birth, first_home);


--
-- Name: subject_subscription_key_v1 subject_subscription_key_v1_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.subject_subscription_key_v1
    ADD CONSTRAINT subject_subscription_key_v1_pkey PRIMARY KEY (input_key, birth);


--
-- Name: subject_subscription_v1 subject_subscription_v1_bootstrap_key; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.subject_subscription_v1
    ADD CONSTRAINT subject_subscription_v1_bootstrap_key UNIQUE (bootstrap);


--
-- Name: subject_subscription_v1 subject_subscription_v1_job_key; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.subject_subscription_v1
    ADD CONSTRAINT subject_subscription_v1_job_key UNIQUE (job);


--
-- Name: subject_subscription_v1 subject_subscription_v1_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.subject_subscription_v1
    ADD CONSTRAINT subject_subscription_v1_pkey PRIMARY KEY (birth);


--
-- Name: trash_item trash_item_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.trash_item
    ADD CONSTRAINT trash_item_pkey PRIMARY KEY (route, owner_id, kind, resource_id, deletion_id);


--
-- Name: trash_item trash_item_ticket_key; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.trash_item
    ADD CONSTRAINT trash_item_ticket_key UNIQUE (ticket);


--
-- Name: trash_recovery trash_recovery_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.trash_recovery
    ADD CONSTRAINT trash_recovery_pkey PRIMARY KEY (route, id);


--
-- Name: work_history_coordinate work_history_coordinate_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.work_history_coordinate
    ADD CONSTRAINT work_history_coordinate_pkey PRIMARY KEY (workflow_id, account_key);


--
-- Name: work_history_installation work_history_installation_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.work_history_installation
    ADD CONSTRAINT work_history_installation_pkey PRIMARY KEY (singleton);


--
-- Name: work_history_original work_history_original_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.work_history_original
    ADD CONSTRAINT work_history_original_pkey PRIMARY KEY (partition_no, work_id);


--
-- Name: work_history_sdk work_history_sdk_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.work_history_sdk
    ADD CONSTRAINT work_history_sdk_pkey PRIMARY KEY (actual);


--
-- Name: work_history_unreceived work_history_unreceived_pkey; Type: CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.work_history_unreceived
    ADD CONSTRAINT work_history_unreceived_pkey PRIMARY KEY (partition_no, account_key, work_id);


--
-- Name: write_basis write_basis_partition_no_position_key; Type: CONSTRAINT; Schema: editorial; Owner: -
--

ALTER TABLE ONLY editorial.write_basis
    ADD CONSTRAINT write_basis_partition_no_position_key UNIQUE (partition_no, "position");


--
-- Name: write_basis write_basis_pkey; Type: CONSTRAINT; Schema: editorial; Owner: -
--

ALTER TABLE ONLY editorial.write_basis
    ADD CONSTRAINT write_basis_pkey PRIMARY KEY (partition_no, transaction_id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: agent_identity_approval_original; Type: INDEX; Schema: core; Owner: -
--

CREATE UNIQUE INDEX agent_identity_approval_original ON core.receipt USING btree (partition_no, transaction_id) WHERE ((principal_kind = 'account'::text) AND (command_kind = 'access.agent-verification.approve'::text));


--
-- Name: agent_identity_history_copy_receiver; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX agent_identity_history_copy_receiver ON core.agent_identity_history_copy USING btree (partition_no, artifact_type, locator, source_route, source_account_id, source_direction, source_receipt_id);


--
-- Name: agent_identity_reversal_original; Type: INDEX; Schema: core; Owner: -
--

CREATE UNIQUE INDEX agent_identity_reversal_original ON core.receipt USING btree (partition_no, transaction_id) WHERE ((principal_kind = 'account'::text) AND (command_kind = ANY (ARRAY['access.agent-verification.released'::text, 'access.agent-verification.revoked'::text, 'access.agent-verification.deleted'::text])));


--
-- Name: agent_identity_reversal_terminal_receipt; Type: INDEX; Schema: core; Owner: -
--

CREATE UNIQUE INDEX agent_identity_reversal_terminal_receipt ON core.receipt USING btree (partition_no, transaction_id) WHERE (command_kind = 'access.agent-verification.reversed'::text);


--
-- Name: commerce_live_copy_receipt_position; Type: INDEX; Schema: core; Owner: -
--

CREATE UNIQUE INDEX commerce_live_copy_receipt_position ON core.receipt USING btree (partition_no, "position") WHERE ((principal_kind = 'account'::text) AND (command_kind = ANY (ARRAY['commerce.checkout.record'::text, 'commerce.checkout.refresh'::text, 'commerce.checkout.apply'::text])));


--
-- Name: commerce_live_copy_receipt_transaction; Type: INDEX; Schema: core; Owner: -
--

CREATE UNIQUE INDEX commerce_live_copy_receipt_transaction ON core.receipt USING btree (partition_no, transaction_id) WHERE ((principal_kind = 'account'::text) AND (command_kind = ANY (ARRAY['commerce.checkout.record'::text, 'commerce.checkout.refresh'::text, 'commerce.checkout.apply'::text])));


--
-- Name: consumer_checkpoint_consumer_idx; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX consumer_checkpoint_consumer_idx ON core.consumer_checkpoint USING btree (consumer, partition_no);


--
-- Name: conversation_activity_publication_source_idx; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX conversation_activity_publication_source_idx ON core.outbox USING btree (partition_no, subject, "position", event_seq) WHERE ((type = 'com.rezics.content.post.published.v1'::text) AND (payload_state = 'present'::text));


--
-- Name: effects_identity_admission_pending_idx; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX effects_identity_admission_pending_idx ON core.outbox USING btree (partition_no, "position") WHERE ((type = 'com.rezics.semantic.identity-epoch.admitted.v1'::text) AND (payload_state = 'present'::text));


--
-- Name: history_event_consumer_open_consumer; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX history_event_consumer_open_consumer ON core.history_event_consumer USING btree (consumer) WHERE (state = 'open'::text);


--
-- Name: history_family_runnable; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX history_family_runnable ON core.history_family_coverage USING btree (next_run, family, account_route, account_id) WHERE (phase = 'scan'::text);


--
-- Name: history_family_stale; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX history_family_stale ON core.history_family_coverage USING btree (domain_generation, family, account_route, account_id) WHERE (phase <> 'scan'::text);


--
-- Name: history_family_watch_source; Type: INDEX; Schema: core; Owner: -
--

CREATE UNIQUE INDEX history_family_watch_source ON core.history_family_watch USING btree (partition_no, artifact_type, source_key);


--
-- Name: history_imports_erasure_due; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX history_imports_erasure_due ON core.history_family_coverage USING btree (next_run, account_route, account_id) WHERE ((family = 'imports'::text) AND (phase = 'complete'::text));


--
-- Name: history_job_acknowledgement; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX history_job_acknowledgement ON core.preference_history_job USING btree (next_run, job_id) WHERE ((acknowledged_at IS NULL) AND ((phase = 'complete'::text) OR ((phase = 'pending'::text) AND (gap = ANY (ARRAY['history-root-proof-unavailable'::text, 'history-family-proof-unavailable'::text, 'auth-copies-proof-unavailable'::text])))));


--
-- Name: history_job_pending; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX history_job_pending ON core.preference_history_job USING btree (job_id) WHERE (phase = 'pending'::text);


--
-- Name: history_locator_artifact; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX history_locator_artifact ON core.history_locator USING btree (partition_no, artifact_type, locator, account_route, account_id);


--
-- Name: history_locator_pending; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX history_locator_pending ON core.history_locator USING btree (partition_no, account_route, account_id, artifact_type, locator) WHERE (state = 'pending'::text);


--
-- Name: history_progress_pending; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX history_progress_pending ON core.history_progress USING btree (account_route, account_id, barrier_id, store_kind, partition_no) WHERE (state = 'pending'::text);


--
-- Name: history_receipt_transaction; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX history_receipt_transaction ON core.receipt USING btree (partition_no, transaction_id);


--
-- Name: history_registry_redrive; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX history_registry_redrive ON core.preference_history_job USING btree (registry_generation, job_id) WHERE (acknowledged_at IS NULL);


--
-- Name: history_work_source; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX history_work_source ON core.history_work USING btree (source_partition, work_id);


--
-- Name: history_writer_type_installed; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX history_writer_type_installed ON core.history_writer_type USING btree (producer, kind_id, variant) WHERE approved;


--
-- Name: history_writer_type_missing; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX history_writer_type_missing ON core.history_writer_type USING btree (producer, kind_id, variant) WHERE (observed AND (NOT approved));


--
-- Name: identity_history_original_job; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX identity_history_original_job ON core.identity_history_original USING btree (job_id, ordinal DESC);


--
-- Name: local_history_work_due; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX local_history_work_due ON core.local_history_work USING btree (receiver, next_attempt, job_id, locator);


--
-- Name: operational_work_mapping_position; Type: INDEX; Schema: core; Owner: -
--

CREATE UNIQUE INDEX operational_work_mapping_position ON core.operational_work_mapping USING btree (partition_no, source_partition, source_position) WHERE (source_domain = 'operational-work/v1'::text);


--
-- Name: operational_work_original_position; Type: INDEX; Schema: core; Owner: -
--

CREATE UNIQUE INDEX operational_work_original_position ON core.operational_work_original USING btree (partition_no, source_position) WHERE (source_domain = 'operational-work/v1'::text);


--
-- Name: preference_history_barrier; Type: INDEX; Schema: core; Owner: -
--

CREATE UNIQUE INDEX preference_history_barrier ON core.preference_history_job USING btree (account_route, account_id, barrier_id);


--
-- Name: preference_history_runnable; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX preference_history_runnable ON core.preference_history_job USING btree (next_run, job_id) WHERE (phase = ANY (ARRAY['scan'::text, 'verify'::text]));


--
-- Name: publisher_operation_retention; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX publisher_operation_retention ON core.publisher_operation USING btree (partition_no, retain_until, original_key) WHERE (result_bytes IS NOT NULL);


--
-- Name: record_history_copy; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX record_history_copy ON core.record_history_locator USING btree (partition_no, artifact_type, locator, source_key);


--
-- Name: record_history_original; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX record_history_original ON core.record_history_locator USING btree (partition_no, original_transaction) WHERE (original_position IS NULL);


--
-- Name: record_history_pending; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX record_history_pending ON core.record_history_locator USING btree (source_key, next_attempt, partition_no, artifact_type, locator) WHERE (state = 'pending'::text);


--
-- Name: record_history_purge_runnable; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX record_history_purge_runnable ON core.record_history_purge USING btree (next_run, source_key, deletion_generation);


--
-- Name: record_history_purge_set_runnable; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX record_history_purge_set_runnable ON core.record_history_purge_set USING btree (source_key, deletion_generation, next_attempt, source_partition, original_transaction);


--
-- Name: record_history_receiving_pending; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX record_history_receiving_pending ON core.record_history_locator USING btree (source_key, next_attempt, partition_no, artifact_type, locator) WHERE ((state = 'pending'::text) OR (gap = 'record-source-native-release-pending'::text));


--
-- Name: record_history_source_set_copy_pending; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX record_history_source_set_copy_pending ON core.record_history_source_set_copy USING btree (source_partition, original_transaction, set_incarnation, next_attempt, partition_no, artifact_type, locator) WHERE ((state = 'pending'::text) OR (gap = 'record-source-native-release-pending'::text));


--
-- Name: record_history_source_set_copy_unpositioned; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX record_history_source_set_copy_unpositioned ON core.record_history_source_set_copy USING btree (source_partition, original_transaction, set_incarnation) WHERE (original_position IS NULL);


--
-- Name: relay_head_change; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX relay_head_change ON core.partition USING btree (relay_head_xid, partition_no) WHERE (relay_head_xid IS NOT NULL);


--
-- Name: semantic_link_input_pending_idx; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX semantic_link_input_pending_idx ON core.outbox USING btree (partition_no, epoch, "position") WHERE ((type = 'com.rezics.semantic.links.changed.v1'::text) AND (payload_state = 'present'::text));


--
-- Name: staff_audit_action; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX staff_audit_action ON core.receipt USING btree (command_kind, created_at DESC, transaction_id DESC, partition_no DESC) WHERE ((principal_kind = 'account'::text) AND (payload_state = 'present'::text) AND (core.staff_audit_target(command_kind, response) IS NOT NULL));


--
-- Name: staff_audit_actor; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX staff_audit_actor ON core.receipt USING btree (principal_id, created_at DESC, transaction_id DESC, partition_no DESC) WHERE ((principal_kind = 'account'::text) AND (payload_state = 'present'::text) AND (core.staff_audit_target(command_kind, response) IS NOT NULL));


--
-- Name: staff_audit_recent; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX staff_audit_recent ON core.receipt USING btree (created_at DESC, transaction_id DESC, partition_no DESC) WHERE ((principal_kind = 'account'::text) AND (payload_state = 'present'::text) AND (core.staff_audit_target(command_kind, response) IS NOT NULL));


--
-- Name: staff_audit_target; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX staff_audit_target ON core.receipt USING btree (core.staff_audit_target(command_kind, response), created_at DESC, transaction_id DESC, partition_no DESC) WHERE ((principal_kind = 'account'::text) AND (payload_state = 'present'::text) AND (core.staff_audit_target(command_kind, response) IS NOT NULL));


--
-- Name: subject_access_original_keys; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX subject_access_original_keys ON core.subject_subscription_key_v1 USING btree (birth, input_key);


--
-- Name: subject_nonzero_command_home; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX subject_nonzero_command_home ON core.partition USING btree (partition_no) WHERE ("position" > 0);


--
-- Name: subject_retention_creation_pin; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX subject_retention_creation_pin ON core.consumer_checkpoint USING btree (partition_no, "position");


--
-- Name: trash_episode; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX trash_episode ON core.trash_item USING btree (route, kind, resource_id, deletion_id);


--
-- Name: trash_owner_cleanup; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX trash_owner_cleanup ON core.trash_item USING btree (route, owner_id, ticket);


--
-- Name: trash_owner_page; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX trash_owner_page ON core.trash_item USING btree (owner_id, restore_until DESC, ticket DESC) WHERE (cleared_at IS NULL);


--
-- Name: trash_proposals; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX trash_proposals ON core.trash_item USING btree (owner_id, restore_until DESC, ((parent_id)::uuid) DESC, ((resource_id)::uuid) DESC) WHERE ((kind = 'contribution'::text) AND (cleared_at IS NULL));


--
-- Name: trash_recovery_actor; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX trash_recovery_actor ON core.trash_recovery USING btree (route, actor_id, id);


--
-- Name: trash_recovery_owner; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX trash_recovery_owner ON core.trash_recovery USING btree (route, owner_id, id);


--
-- Name: trash_retained_page; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX trash_retained_page ON core.trash_item USING btree (owner_id, COALESCE(cleared_at, restore_until) DESC, ticket DESC);


--
-- Name: trash_source; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX trash_source ON core.trash_item USING btree (route, owner_id, kind, resource_id, deleted_at DESC, deletion_id DESC);


--
-- Name: work_history_actual; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX work_history_actual ON core.history_work USING btree (((request ->> 'workflowId'::text)), partition_no, work_id) WHERE ((request IS NOT NULL) AND (octet_length((request ->> 'workflowId'::text)) <= 1024));


--
-- Name: work_history_coordinate_account; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX work_history_coordinate_account ON core.work_history_coordinate USING btree (account_key);


--
-- Name: work_history_locator_prefix; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX work_history_locator_prefix ON core.history_locator USING btree (partition_no) WHERE (artifact_type = 'durable-work/v1'::text);


--
-- Name: work_history_sdk_coordinate; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX work_history_sdk_coordinate ON core.work_history_sdk USING btree (actual) WHERE (kind = 'coordinate'::text);


--
-- Name: work_history_sdk_work; Type: INDEX; Schema: core; Owner: -
--

CREATE UNIQUE INDEX work_history_sdk_work ON core.work_history_sdk USING btree (work_id) WHERE (work_id IS NOT NULL);


--
-- Name: work_history_unreceived_work; Type: INDEX; Schema: core; Owner: -
--

CREATE INDEX work_history_unreceived_work ON core.work_history_unreceived USING btree (partition_no, work_id);


--
-- Name: history_event_consumer agent_identity_consumer_enrollment; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER agent_identity_consumer_enrollment BEFORE INSERT OR DELETE OR UPDATE ON core.history_event_consumer FOR EACH ROW EXECUTE FUNCTION core.agent_identity_receiving_enrollment();


--
-- Name: agent_identity_history_copy agent_identity_history_copy_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER agent_identity_history_copy_guard BEFORE INSERT OR DELETE OR UPDATE ON core.agent_identity_history_copy FOR EACH ROW EXECUTE FUNCTION core.agent_identity_history_copy_guard();


--
-- Name: agent_identity_work agent_identity_history_initial; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER agent_identity_history_initial BEFORE INSERT ON core.agent_identity_work FOR EACH ROW EXECUTE FUNCTION core.guard_agent_identity_work();

ALTER TABLE core.agent_identity_work ENABLE ALWAYS TRIGGER agent_identity_history_initial;


--
-- Name: agent_identity_history_copy agent_identity_inventory_copy_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER agent_identity_inventory_copy_guard BEFORE INSERT ON core.agent_identity_history_copy FOR EACH ROW EXECUTE FUNCTION core.agent_identity_inventory_copy_guard();


--
-- Name: agent_identity_inventory agent_identity_inventory_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER agent_identity_inventory_guard BEFORE INSERT OR DELETE OR UPDATE ON core.agent_identity_inventory FOR EACH ROW EXECUTE FUNCTION core.agent_identity_inventory_guard();


--
-- Name: agent_identity_inventory agent_identity_inventory_native_commit; Type: TRIGGER; Schema: core; Owner: -
--

CREATE CONSTRAINT TRIGGER agent_identity_inventory_native_commit AFTER INSERT OR UPDATE ON core.agent_identity_inventory DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION core.validate_agent_identity_inventory();


--
-- Name: agent_identity_inventory agent_identity_inventory_restore_generation; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER agent_identity_inventory_restore_generation BEFORE INSERT ON core.agent_identity_inventory FOR EACH ROW EXECUTE FUNCTION core.stamp_agent_identity_inventory_restore();


--
-- Name: agent_identity_history_copy agent_identity_recovery_copy_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER agent_identity_recovery_copy_guard BEFORE INSERT ON core.agent_identity_history_copy FOR EACH ROW EXECUTE FUNCTION core.agent_identity_recovery_copy_guard();

ALTER TABLE core.agent_identity_history_copy ENABLE ALWAYS TRIGGER agent_identity_recovery_copy_guard;


--
-- Name: agent_identity_recovery_inventory agent_identity_recovery_inventory_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER agent_identity_recovery_inventory_guard BEFORE INSERT OR DELETE OR UPDATE ON core.agent_identity_recovery_inventory FOR EACH ROW EXECUTE FUNCTION core.agent_identity_recovery_inventory_guard();

ALTER TABLE core.agent_identity_recovery_inventory ENABLE ALWAYS TRIGGER agent_identity_recovery_inventory_guard;


--
-- Name: agent_identity_recovery_inventory agent_identity_recovery_inventory_native_commit; Type: TRIGGER; Schema: core; Owner: -
--

CREATE CONSTRAINT TRIGGER agent_identity_recovery_inventory_native_commit AFTER INSERT OR UPDATE ON core.agent_identity_recovery_inventory DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION core.validate_agent_identity_recovery_inventory();


--
-- Name: history_locator agent_identity_role_enrollment; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER agent_identity_role_enrollment BEFORE INSERT OR DELETE OR UPDATE OF partition_no, account_route, account_id, artifact_type, locator, roles, minimizer_version ON core.history_locator FOR EACH ROW EXECUTE FUNCTION core.agent_identity_receiving_enrollment();


--
-- Name: agent_identity_sdk_obligation agent_identity_sdk_obligation_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER agent_identity_sdk_obligation_guard BEFORE INSERT OR DELETE OR UPDATE ON core.agent_identity_sdk_obligation FOR EACH ROW EXECUTE FUNCTION core.agent_identity_sdk_obligation_guard();


--
-- Name: agent_identity_work agent_identity_work_immutable; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER agent_identity_work_immutable BEFORE DELETE OR UPDATE ON core.agent_identity_work FOR EACH ROW EXECUTE FUNCTION core.guard_agent_identity_work();

ALTER TABLE core.agent_identity_work ENABLE ALWAYS TRIGGER agent_identity_work_immutable;


--
-- Name: agent_identity_work_source agent_identity_work_source_immutable; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER agent_identity_work_source_immutable BEFORE DELETE OR UPDATE ON core.agent_identity_work_source FOR EACH ROW EXECUTE FUNCTION core.guard_agent_identity_work();

ALTER TABLE core.agent_identity_work_source ENABLE ALWAYS TRIGGER agent_identity_work_source_immutable;


--
-- Name: agent_identity_work_source agent_identity_work_source_native; Type: TRIGGER; Schema: core; Owner: -
--

CREATE CONSTRAINT TRIGGER agent_identity_work_source_native AFTER INSERT ON core.agent_identity_work_source DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION core.validate_agent_identity_work_source();


--
-- Name: partition context_directory_home_change; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER context_directory_home_change AFTER UPDATE OF epoch, write_state ON core.partition FOR EACH ROW EXECUTE FUNCTION semantic.context_directory_invalidate_home();


--
-- Name: partition follow_count_source_topology; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER follow_count_source_topology AFTER INSERT ON core.partition FOR EACH ROW EXECUTE FUNCTION library.install_follow_count_partition();


--
-- Name: consumer_checkpoint freshness_ceiling; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER freshness_ceiling AFTER INSERT ON core.consumer_checkpoint FOR EACH ROW EXECUTE FUNCTION search.maintain_freshness_home();

ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_ceiling;


--
-- Name: partition freshness_home_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER freshness_home_truncate AFTER TRUNCATE ON core.partition FOR EACH STATEMENT EXECUTE FUNCTION search.maintain_freshness_home();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER freshness_home_truncate;


--
-- Name: outbox freshness_observation_removed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER freshness_observation_removed AFTER DELETE ON core.outbox REFERENCING OLD TABLE AS removed FOR EACH STATEMENT EXECUTE FUNCTION search.reset_deleted_freshness_points();

ALTER TABLE core.outbox ENABLE ALWAYS TRIGGER freshness_observation_removed;


--
-- Name: outbox freshness_observation_reset; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER freshness_observation_reset AFTER TRUNCATE ON core.outbox FOR EACH STATEMENT EXECUTE FUNCTION search.reset_freshness_observation();

ALTER TABLE core.outbox ENABLE ALWAYS TRIGGER freshness_observation_reset;


--
-- Name: outbox freshness_observation_timestamp; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER freshness_observation_timestamp AFTER UPDATE OF partition_no, "position", event_seq, recorded_at ON core.outbox FOR EACH STATEMENT EXECUTE FUNCTION search.reset_freshness_observation();

ALTER TABLE core.outbox ENABLE ALWAYS TRIGGER freshness_observation_timestamp;


--
-- Name: consumer_checkpoint freshness_position; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER freshness_position AFTER INSERT OR DELETE ON core.consumer_checkpoint FOR EACH ROW EXECUTE FUNCTION search.group_freshness_checkpoint();

ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_position;


--
-- Name: partition freshness_position; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER freshness_position AFTER INSERT OR DELETE OR UPDATE OF partition_no, "position" ON core.partition FOR EACH ROW EXECUTE FUNCTION search.maintain_freshness_home();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER freshness_position;


--
-- Name: consumer_checkpoint freshness_roster; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER freshness_roster AFTER UPDATE ON core.consumer_checkpoint REFERENCING OLD TABLE AS checkpoints_before NEW TABLE AS checkpoints_after FOR EACH STATEMENT EXECUTE FUNCTION search.group_freshness_checkpoint_updates();

ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_roster;


--
-- Name: consumer_checkpoint freshness_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER freshness_truncate AFTER TRUNCATE ON core.consumer_checkpoint FOR EACH STATEMENT EXECUTE FUNCTION search.truncate_freshness_groups();

ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_truncate;


--
-- Name: partition freshness_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER freshness_truncate AFTER TRUNCATE ON core.partition FOR EACH STATEMENT EXECUTE FUNCTION search.truncate_freshness_groups();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER freshness_truncate;


--
-- Name: history_locator history_agent_identity_locator_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_agent_identity_locator_guard BEFORE UPDATE OF state, proof_barrier ON core.history_locator FOR EACH ROW EXECUTE FUNCTION core.guard_agent_identity_history_receiving();

ALTER TABLE core.history_locator ENABLE ALWAYS TRIGGER history_agent_identity_locator_guard;


--
-- Name: history_receiving_proof history_agent_identity_receiving_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_agent_identity_receiving_guard BEFORE INSERT ON core.history_receiving_proof FOR EACH ROW EXECUTE FUNCTION core.guard_agent_identity_history_receiving();

ALTER TABLE core.history_receiving_proof ENABLE ALWAYS TRIGGER history_agent_identity_receiving_guard;


--
-- Name: history_work history_agent_identity_retirement_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_agent_identity_retirement_guard BEFORE INSERT OR DELETE OR UPDATE ON core.history_work FOR EACH ROW EXECUTE FUNCTION core.guard_agent_identity_sdk_retirement();

ALTER TABLE core.history_work ENABLE ALWAYS TRIGGER history_agent_identity_retirement_guard;


--
-- Name: history_event_consumer history_consumer_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_consumer_changed AFTER INSERT ON core.history_event_consumer REFERENCING NEW TABLE AS added FOR EACH STATEMENT EXECUTE FUNCTION core.history_consumer_changed();


--
-- Name: history_event_consumer history_family_consumer_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_family_consumer_changed AFTER DELETE OR UPDATE ON core.history_event_consumer FOR EACH ROW EXECUTE FUNCTION core.history_family_consumer_changed();


--
-- Name: history_family_definition history_family_definition_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_family_definition_changed AFTER INSERT OR DELETE OR UPDATE OF version, digest, sources, registry_digest ON core.history_family_definition FOR EACH ROW EXECUTE FUNCTION core.history_family_domain_changed();


--
-- Name: history_family_enrollment history_family_enrollment_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_family_enrollment_changed AFTER INSERT OR DELETE OR UPDATE ON core.history_family_enrollment FOR EACH ROW EXECUTE FUNCTION core.history_family_scope_changed();


--
-- Name: preference_history_job history_family_job_admitted; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_family_job_admitted AFTER INSERT ON core.preference_history_job FOR EACH ROW EXECUTE FUNCTION core.history_family_job_admitted();


--
-- Name: history_locator history_family_locator_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_family_locator_changed AFTER INSERT OR DELETE OR UPDATE ON core.history_locator FOR EACH ROW EXECUTE FUNCTION core.history_family_scope_changed();


--
-- Name: outbox history_family_outbox_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_family_outbox_changed AFTER DELETE OR UPDATE ON core.outbox FOR EACH ROW EXECUTE FUNCTION core.history_family_physical_changed();


--
-- Name: history_locator history_family_preserve_locator; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_family_preserve_locator BEFORE DELETE OR UPDATE ON core.history_locator FOR EACH ROW EXECUTE FUNCTION core.history_family_preserve_locator();


--
-- Name: receipt history_family_receipt_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_family_receipt_changed AFTER DELETE OR UPDATE ON core.receipt FOR EACH ROW EXECUTE FUNCTION core.history_family_physical_changed();


--
-- Name: history_receiving_proof history_family_receiving_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_family_receiving_changed AFTER INSERT ON core.history_receiving_proof FOR EACH ROW EXECUTE FUNCTION core.history_family_scope_changed();


--
-- Name: history_registry history_family_registry_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_family_registry_changed AFTER INSERT OR DELETE OR UPDATE ON core.history_registry FOR EACH ROW EXECUTE FUNCTION core.history_family_domain_changed();


--
-- Name: partition history_family_route_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_family_route_changed AFTER INSERT OR DELETE OR UPDATE OF partition_no, node, write_state, moved_to, epoch ON core.partition FOR EACH STATEMENT EXECUTE FUNCTION core.history_family_domain_changed();


--
-- Name: history_seal history_family_seal_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_family_seal_changed AFTER DELETE OR UPDATE ON core.history_seal FOR EACH ROW EXECUTE FUNCTION core.history_seal_invalidated();


--
-- Name: history_family_enrollment history_family_validate_enrollment; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_family_validate_enrollment BEFORE INSERT OR UPDATE ON core.history_family_enrollment FOR EACH ROW EXECUTE FUNCTION core.history_family_validate_enrollment();


--
-- Name: history_family_watch history_family_watch_immutable; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_family_watch_immutable BEFORE DELETE OR UPDATE ON core.history_family_watch FOR EACH ROW EXECUTE FUNCTION core.history_receiving_proof_immutable();


--
-- Name: history_work history_family_work_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_family_work_changed AFTER DELETE OR UPDATE ON core.history_work FOR EACH ROW EXECUTE FUNCTION core.history_family_physical_changed();


--
-- Name: history_locator history_locator_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_locator_guard BEFORE INSERT OR UPDATE OF partition_no, account_route, account_id, artifact_type, locator, roles, minimizer_version ON core.history_locator FOR EACH ROW EXECUTE FUNCTION core.history_guard_locator();


--
-- Name: outbox history_outbox_irreversible; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_outbox_irreversible BEFORE UPDATE ON core.outbox FOR EACH ROW EXECUTE FUNCTION core.history_payload_irreversible();


--
-- Name: outbox history_outbox_writer; Type: TRIGGER; Schema: core; Owner: -
--

CREATE CONSTRAINT TRIGGER history_outbox_writer AFTER INSERT ON core.outbox DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION core.history_require_writer();

ALTER TABLE core.outbox ENABLE ALWAYS TRIGGER history_outbox_writer;


--
-- Name: receipt history_receipt_irreversible; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_receipt_irreversible BEFORE UPDATE ON core.receipt FOR EACH ROW EXECUTE FUNCTION core.history_payload_irreversible();


--
-- Name: receipt history_receipt_writer; Type: TRIGGER; Schema: core; Owner: -
--

CREATE CONSTRAINT TRIGGER history_receipt_writer AFTER INSERT ON core.receipt DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION core.history_require_writer();

ALTER TABLE core.receipt ENABLE ALWAYS TRIGGER history_receipt_writer;


--
-- Name: history_receiving_proof history_receiving_proof_immutable; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_receiving_proof_immutable BEFORE DELETE OR UPDATE ON core.history_receiving_proof FOR EACH ROW EXECUTE FUNCTION core.history_receiving_proof_immutable();


--
-- Name: history_work history_retirement_irreversible; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_retirement_irreversible BEFORE UPDATE ON core.history_work FOR EACH ROW EXECUTE FUNCTION core.history_retirement_irreversible();


--
-- Name: history_seal history_seal_preserve; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_seal_preserve BEFORE DELETE OR UPDATE ON core.history_seal FOR EACH ROW EXECUTE FUNCTION core.history_preserve_seal();


--
-- Name: history_work history_work_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_work_changed AFTER UPDATE OF owner_ready, absence_verified ON core.history_work FOR EACH ROW EXECUTE FUNCTION core.history_work_changed();


--
-- Name: history_writer_cut history_writer_cut_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_writer_cut_changed BEFORE DELETE OR UPDATE ON core.history_writer_cut FOR EACH ROW EXECUTE FUNCTION core.history_writer_changed();


--
-- Name: history_writer_home history_writer_home_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_writer_home_changed BEFORE DELETE OR UPDATE ON core.history_writer_home FOR EACH ROW EXECUTE FUNCTION core.history_writer_changed();


--
-- Name: history_writer_policy history_writer_policy_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_writer_policy_changed BEFORE DELETE OR UPDATE ON core.history_writer_policy FOR EACH ROW EXECUTE FUNCTION core.history_writer_changed();


--
-- Name: history_writer_type history_writer_type_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER history_writer_type_changed AFTER INSERT OR DELETE OR UPDATE ON core.history_writer_type FOR EACH ROW EXECUTE FUNCTION core.history_writer_changed();


--
-- Name: partition identity_basis_topology; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER identity_basis_topology AFTER INSERT OR DELETE OR UPDATE OF partition_no, epoch, node, write_state, moved_to ON core.partition FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_basis_topology();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER identity_basis_topology;


--
-- Name: partition identity_basis_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER identity_basis_truncate BEFORE TRUNCATE ON core.partition FOR EACH STATEMENT EXECUTE FUNCTION semantic.truncate_identity_basis_source();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER identity_basis_truncate;


--
-- Name: partition identity_epoch_prearm_owner_gate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER identity_epoch_prearm_owner_gate BEFORE DELETE OR UPDATE ON core.partition FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_prearm_owner();


--
-- Name: identity_fx_original identity_fx_original_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER identity_fx_original_guard BEFORE DELETE OR UPDATE ON core.identity_fx_original FOR EACH ROW EXECUTE FUNCTION core.guard_identity_original_control();


--
-- Name: identity_fx_receiving identity_fx_receiving_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER identity_fx_receiving_guard BEFORE DELETE OR UPDATE ON core.identity_fx_receiving FOR EACH ROW EXECUTE FUNCTION core.guard_identity_original_control();


--
-- Name: identity_history_allocation identity_history_allocation_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER identity_history_allocation_guard BEFORE INSERT OR DELETE OR UPDATE ON core.identity_history_allocation FOR EACH ROW EXECUTE FUNCTION core.guard_identity_history_allocation();


--
-- Name: identity_history_original identity_history_original_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER identity_history_original_guard BEFORE DELETE OR UPDATE ON core.identity_history_original FOR EACH ROW EXECUTE FUNCTION core.guard_identity_original_control();


--
-- Name: partition live_copy_partition_activation_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER live_copy_partition_activation_guard BEFORE INSERT OR UPDATE ON core.partition FOR EACH ROW EXECUTE FUNCTION access.live_copy_partition_activation_guard();


--
-- Name: history_work operational_work_custody_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_custody_guard BEFORE INSERT OR DELETE OR UPDATE ON core.history_work FOR EACH ROW EXECUTE FUNCTION core.operational_work_custody_guard();

ALTER TABLE core.history_work ENABLE ALWAYS TRIGGER operational_work_custody_guard;


--
-- Name: operational_work_episode operational_work_episode_immutable; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_episode_immutable BEFORE DELETE OR UPDATE ON core.operational_work_episode FOR EACH ROW EXECUTE FUNCTION core.operational_work_immutable();

ALTER TABLE core.operational_work_episode ENABLE ALWAYS TRIGGER operational_work_episode_immutable;


--
-- Name: operational_work_episode operational_work_episode_no_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_episode_no_truncate BEFORE TRUNCATE ON core.operational_work_episode FOR EACH STATEMENT EXECUTE FUNCTION core.operational_work_immutable();

ALTER TABLE core.operational_work_episode ENABLE ALWAYS TRIGGER operational_work_episode_no_truncate;


--
-- Name: operational_work_head operational_work_head_bound; Type: TRIGGER; Schema: core; Owner: -
--

CREATE CONSTRAINT TRIGGER operational_work_head_bound AFTER INSERT OR UPDATE ON core.operational_work_head DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION core.operational_work_head_bound();

ALTER TABLE core.operational_work_head ENABLE ALWAYS TRIGGER operational_work_head_bound;


--
-- Name: operational_work_head operational_work_head_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_head_guard BEFORE INSERT OR DELETE OR UPDATE ON core.operational_work_head FOR EACH ROW EXECUTE FUNCTION core.operational_work_head_guard();

ALTER TABLE core.operational_work_head ENABLE ALWAYS TRIGGER operational_work_head_guard;


--
-- Name: operational_work_head operational_work_head_no_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_head_no_truncate BEFORE TRUNCATE ON core.operational_work_head FOR EACH STATEMENT EXECUTE FUNCTION core.operational_work_head_guard();

ALTER TABLE core.operational_work_head ENABLE ALWAYS TRIGGER operational_work_head_no_truncate;


--
-- Name: history_locator operational_work_locator_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_locator_guard BEFORE DELETE OR UPDATE ON core.history_locator FOR EACH ROW EXECUTE FUNCTION core.operational_work_custody_guard();

ALTER TABLE core.history_locator ENABLE ALWAYS TRIGGER operational_work_locator_guard;


--
-- Name: operational_work_mapping operational_work_mapping_immutable; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_mapping_immutable BEFORE DELETE OR UPDATE ON core.operational_work_mapping FOR EACH ROW EXECUTE FUNCTION core.operational_work_immutable();

ALTER TABLE core.operational_work_mapping ENABLE ALWAYS TRIGGER operational_work_mapping_immutable;


--
-- Name: operational_work_mapping operational_work_mapping_no_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_mapping_no_truncate BEFORE TRUNCATE ON core.operational_work_mapping FOR EACH STATEMENT EXECUTE FUNCTION core.operational_work_immutable();

ALTER TABLE core.operational_work_mapping ENABLE ALWAYS TRIGGER operational_work_mapping_no_truncate;


--
-- Name: operational_work_mapping operational_work_mapping_stamp; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_mapping_stamp BEFORE INSERT ON core.operational_work_mapping FOR EACH ROW EXECUTE FUNCTION core.operational_work_mapping_stamp();

ALTER TABLE core.operational_work_mapping ENABLE ALWAYS TRIGGER operational_work_mapping_stamp;


--
-- Name: operational_work_original operational_work_original_immutable; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_original_immutable BEFORE DELETE OR UPDATE ON core.operational_work_original FOR EACH ROW EXECUTE FUNCTION core.operational_work_immutable();

ALTER TABLE core.operational_work_original ENABLE ALWAYS TRIGGER operational_work_original_immutable;


--
-- Name: operational_work_original operational_work_original_no_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_original_no_truncate BEFORE TRUNCATE ON core.operational_work_original FOR EACH STATEMENT EXECUTE FUNCTION core.operational_work_immutable();

ALTER TABLE core.operational_work_original ENABLE ALWAYS TRIGGER operational_work_original_no_truncate;


--
-- Name: operational_work_original operational_work_position_binding; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_position_binding BEFORE INSERT ON core.operational_work_original FOR EACH ROW EXECUTE FUNCTION core.operational_work_position_binding();

ALTER TABLE core.operational_work_original ENABLE ALWAYS TRIGGER operational_work_position_binding;


--
-- Name: history_receiving_proof operational_work_receiving_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_receiving_guard BEFORE INSERT ON core.history_receiving_proof FOR EACH ROW EXECUTE FUNCTION core.operational_work_custody_guard();

ALTER TABLE core.history_receiving_proof ENABLE ALWAYS TRIGGER operational_work_receiving_guard;


--
-- Name: operational_work_original operational_work_require_native_seal; Type: TRIGGER; Schema: core; Owner: -
--

CREATE CONSTRAINT TRIGGER operational_work_require_native_seal AFTER INSERT ON core.operational_work_original DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION core.operational_work_require_native_seal();

ALTER TABLE core.operational_work_original ENABLE ALWAYS TRIGGER operational_work_require_native_seal;


--
-- Name: history_locator operational_work_role_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_role_guard BEFORE INSERT OR UPDATE ON core.history_locator FOR EACH ROW EXECUTE FUNCTION core.operational_work_role_guard();

ALTER TABLE core.history_locator ENABLE ALWAYS TRIGGER operational_work_role_guard;


--
-- Name: operational_work_selected_continuation operational_work_selected_continuation_bound; Type: TRIGGER; Schema: core; Owner: -
--

CREATE CONSTRAINT TRIGGER operational_work_selected_continuation_bound AFTER INSERT ON core.operational_work_selected_continuation DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION core.operational_work_selected_continuation_bound();

ALTER TABLE core.operational_work_selected_continuation ENABLE ALWAYS TRIGGER operational_work_selected_continuation_bound;


--
-- Name: operational_work_selected_continuation operational_work_selected_continuation_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_selected_continuation_guard BEFORE DELETE OR UPDATE ON core.operational_work_selected_continuation FOR EACH ROW EXECUTE FUNCTION core.operational_work_selection_guard();

ALTER TABLE core.operational_work_selected_continuation ENABLE ALWAYS TRIGGER operational_work_selected_continuation_guard;


--
-- Name: operational_work_selected_continuation operational_work_selected_continuation_no_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_selected_continuation_no_truncate BEFORE TRUNCATE ON core.operational_work_selected_continuation FOR EACH STATEMENT EXECUTE FUNCTION core.operational_work_selection_guard();

ALTER TABLE core.operational_work_selected_continuation ENABLE ALWAYS TRIGGER operational_work_selected_continuation_no_truncate;


--
-- Name: operational_work_selection operational_work_selection_guard; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_selection_guard BEFORE DELETE OR UPDATE ON core.operational_work_selection FOR EACH ROW EXECUTE FUNCTION core.operational_work_selection_guard();

ALTER TABLE core.operational_work_selection ENABLE ALWAYS TRIGGER operational_work_selection_guard;


--
-- Name: operational_work_selection operational_work_selection_no_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER operational_work_selection_no_truncate BEFORE TRUNCATE ON core.operational_work_selection FOR EACH STATEMENT EXECUTE FUNCTION core.operational_work_selection_guard();

ALTER TABLE core.operational_work_selection ENABLE ALWAYS TRIGGER operational_work_selection_no_truncate;


--
-- Name: partition partition_coverage_change; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER partition_coverage_change AFTER INSERT OR DELETE OR UPDATE OF partition_no, node, write_state, moved_to, epoch ON core.partition FOR EACH ROW EXECUTE FUNCTION core.capture_partition_coverage();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER partition_coverage_change;


--
-- Name: partition partition_coverage_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER partition_coverage_truncate AFTER TRUNCATE ON core.partition FOR EACH STATEMENT EXECUTE FUNCTION core.clear_partition_coverage();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER partition_coverage_truncate;


--
-- Name: partition partition_publication_authority_move; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER partition_publication_authority_move AFTER UPDATE OF node, write_state, moved_to, epoch ON core.partition FOR EACH ROW EXECUTE FUNCTION core.reset_publication_authority_on_move();


--
-- Name: consumer_checkpoint public_filter_ack_checkpoint_loss; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER public_filter_ack_checkpoint_loss AFTER DELETE OR UPDATE OF epoch, "position", partition_no, consumer ON core.consumer_checkpoint FOR EACH ROW EXECUTE FUNCTION search.public_filter_ack_checkpoint_loss();


--
-- Name: consumer_checkpoint public_filter_creation_checkpoint_retained; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER public_filter_creation_checkpoint_retained BEFORE DELETE OR UPDATE ON core.consumer_checkpoint FOR EACH ROW EXECUTE FUNCTION semantic.retain_public_filter_creation_checkpoint();


--
-- Name: partition public_filter_population_owner; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER public_filter_population_owner AFTER UPDATE OF epoch, write_state ON core.partition FOR EACH ROW EXECUTE FUNCTION semantic.fence_public_filter_population();


--
-- Name: partition public_filter_repair_owner_revision; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER public_filter_repair_owner_revision AFTER UPDATE OF epoch, write_state, "position" ON core.partition FOR EACH ROW WHEN (((old.epoch IS DISTINCT FROM new.epoch) OR (old.write_state IS DISTINCT FROM new.write_state) OR (new."position" < old."position"))) EXECUTE FUNCTION search.mark_public_filter_repair_owner();


--
-- Name: partition publication_subject_handoff_home_gate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER publication_subject_handoff_home_gate BEFORE UPDATE OF node, write_state, moved_to, epoch ON core.partition FOR EACH ROW EXECUTE FUNCTION community.guard_publication_subject_handoff_home();


--
-- Name: record_history_locator record_history_preserve_copy; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER record_history_preserve_copy BEFORE DELETE OR UPDATE ON core.record_history_locator FOR EACH ROW EXECUTE FUNCTION core.record_history_preserve_copy();


--
-- Name: record_history_purge_set record_history_preserve_purge_set; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER record_history_preserve_purge_set BEFORE DELETE OR UPDATE ON core.record_history_purge_set FOR EACH ROW EXECUTE FUNCTION core.record_history_preserve_purge_set();


--
-- Name: record_history_source_set record_history_preserve_source_set; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER record_history_preserve_source_set BEFORE DELETE OR UPDATE ON core.record_history_source_set FOR EACH ROW EXECUTE FUNCTION core.record_history_preserve_source_set();


--
-- Name: record_history_source_set_copy record_history_preserve_source_set_copy; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER record_history_preserve_source_set_copy BEFORE DELETE OR UPDATE ON core.record_history_source_set_copy FOR EACH ROW EXECUTE FUNCTION core.record_history_preserve_source_set();


--
-- Name: partition record_purge_source_home_gate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER record_purge_source_home_gate BEFORE UPDATE OF epoch, write_state, moved_to ON core.partition FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_source_home_gate();


--
-- Name: consumer_checkpoint relay_checkpoint_delete; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER relay_checkpoint_delete AFTER DELETE OR TRUNCATE ON core.consumer_checkpoint FOR EACH STATEMENT EXECUTE FUNCTION core.invalidate_relay_checkpoints();


--
-- Name: consumer_checkpoint relay_checkpoint_rewind; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER relay_checkpoint_rewind AFTER UPDATE OF partition_no, consumer, "position" ON core.consumer_checkpoint FOR EACH ROW WHEN ((((old.partition_no IS DISTINCT FROM new.partition_no) OR (old.consumer IS DISTINCT FROM new.consumer)) OR (new."position" < old."position"))) EXECUTE FUNCTION core.invalidate_relay_checkpoints();


--
-- Name: partition relay_head_change; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER relay_head_change BEFORE INSERT OR UPDATE OF partition_no, "position" ON core.partition FOR EACH ROW EXECUTE FUNCTION core.mark_relay_head_change();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER relay_head_change;


--
-- Name: consumer_checkpoint release_ordinary_link_delivery; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER release_ordinary_link_delivery AFTER UPDATE OF epoch, "position" ON core.consumer_checkpoint FOR EACH ROW WHEN (((new.consumer = 'semantic_links'::text) AND (ROW(new.epoch, new."position") > ROW(COALESCE(old.epoch, 0), old."position")))) EXECUTE FUNCTION semantic.release_ordinary_link_delivery();


--
-- Name: partition subject_cut_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_cut_changed AFTER UPDATE ON core.partition FOR EACH ROW WHEN (((((old.partition_no IS DISTINCT FROM new.partition_no) OR (old.epoch IS DISTINCT FROM new.epoch)) OR (old.write_state IS DISTINCT FROM new.write_state)) OR (new."position" < old."position"))) EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('partition_no');

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER subject_cut_changed;


--
-- Name: publication_authority_epoch subject_cut_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_cut_changed AFTER UPDATE ON core.publication_authority_epoch FOR EACH ROW WHEN (((old.home_no IS DISTINCT FROM new.home_no) OR (old.generation IS DISTINCT FROM new.generation))) EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('home_no');

ALTER TABLE core.publication_authority_epoch ENABLE ALWAYS TRIGGER subject_cut_changed;


--
-- Name: subject_cleanup_v1 subject_cut_changed; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_cut_changed AFTER UPDATE ON core.subject_cleanup_v1 FOR EACH ROW WHEN ((old.* IS DISTINCT FROM new.*)) EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('home');

ALTER TABLE core.subject_cleanup_v1 ENABLE ALWAYS TRIGGER subject_cut_changed;


--
-- Name: partition subject_cut_rows; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_cut_rows AFTER INSERT OR DELETE ON core.partition FOR EACH ROW EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('partition_no');

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER subject_cut_rows;


--
-- Name: publication_authority_epoch subject_cut_rows; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_cut_rows AFTER INSERT OR DELETE ON core.publication_authority_epoch FOR EACH ROW EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('home_no');

ALTER TABLE core.publication_authority_epoch ENABLE ALWAYS TRIGGER subject_cut_rows;


--
-- Name: subject_cleanup_v1 subject_cut_rows; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_cut_rows AFTER INSERT OR DELETE ON core.subject_cleanup_v1 FOR EACH ROW EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('home');

ALTER TABLE core.subject_cleanup_v1 ENABLE ALWAYS TRIGGER subject_cut_rows;


--
-- Name: partition subject_cut_truncated; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_cut_truncated AFTER TRUNCATE ON core.partition FOR EACH STATEMENT EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('partition_no');

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER subject_cut_truncated;


--
-- Name: publication_authority_epoch subject_cut_truncated; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_cut_truncated AFTER TRUNCATE ON core.publication_authority_epoch FOR EACH STATEMENT EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('home_no');

ALTER TABLE core.publication_authority_epoch ENABLE ALWAYS TRIGGER subject_cut_truncated;


--
-- Name: subject_cleanup_v1 subject_cut_truncated; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_cut_truncated AFTER TRUNCATE ON core.subject_cleanup_v1 FOR EACH STATEMENT EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('home');

ALTER TABLE core.subject_cleanup_v1 ENABLE ALWAYS TRIGGER subject_cut_truncated;


--
-- Name: subject_retention_page_v1 subject_retention_immutable; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_retention_immutable BEFORE DELETE OR UPDATE ON core.subject_retention_page_v1 FOR EACH ROW EXECUTE FUNCTION core.retain_subject_original_v1();


--
-- Name: subject_subscription_key_v1 subject_retention_immutable; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_retention_immutable BEFORE DELETE OR UPDATE ON core.subject_subscription_key_v1 FOR EACH ROW EXECUTE FUNCTION core.retain_subject_original_v1();


--
-- Name: subject_subscription_v1 subject_retention_immutable; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_retention_immutable BEFORE DELETE OR UPDATE ON core.subject_subscription_v1 FOR EACH ROW EXECUTE FUNCTION core.retain_subject_original_v1();


--
-- Name: outbox subject_retention_outbox; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_retention_outbox BEFORE DELETE OR UPDATE OF partition_no, "position", epoch, event_seq, event_count, id, type, subject, data, payload_state ON core.outbox FOR EACH ROW EXECUTE FUNCTION core.guard_subject_retention_v1('command');

ALTER TABLE core.outbox ENABLE ALWAYS TRIGGER subject_retention_outbox;


--
-- Name: partition subject_retention_placement; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_retention_placement AFTER UPDATE OF node, write_state, epoch, moved_to ON core.partition FOR EACH ROW WHEN (((((old.node IS DISTINCT FROM new.node) OR (old.write_state IS DISTINCT FROM new.write_state)) OR (old.epoch IS DISTINCT FROM new.epoch)) OR (old.moved_to IS DISTINCT FROM new.moved_to))) EXECUTE FUNCTION core.fence_subject_retention_placement();

ALTER TABLE core.partition ENABLE ALWAYS TRIGGER subject_retention_placement;


--
-- Name: outbox subject_retention_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_retention_truncate BEFORE TRUNCATE ON core.outbox FOR EACH STATEMENT EXECUTE FUNCTION core.guard_subject_retention_v1();

ALTER TABLE core.outbox ENABLE ALWAYS TRIGGER subject_retention_truncate;


--
-- Name: subject_cleanup_v1 subject_retention_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_retention_truncate BEFORE TRUNCATE ON core.subject_cleanup_v1 FOR EACH STATEMENT EXECUTE FUNCTION core.retain_subject_original_v1();


--
-- Name: subject_retention_domain subject_retention_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_retention_truncate BEFORE TRUNCATE ON core.subject_retention_domain FOR EACH STATEMENT EXECUTE FUNCTION core.retain_subject_original_v1();


--
-- Name: subject_retention_page_v1 subject_retention_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_retention_truncate BEFORE TRUNCATE ON core.subject_retention_page_v1 FOR EACH STATEMENT EXECUTE FUNCTION core.retain_subject_original_v1();


--
-- Name: subject_subscription_key_v1 subject_retention_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_retention_truncate BEFORE TRUNCATE ON core.subject_subscription_key_v1 FOR EACH STATEMENT EXECUTE FUNCTION core.retain_subject_original_v1();


--
-- Name: subject_subscription_v1 subject_retention_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_retention_truncate BEFORE TRUNCATE ON core.subject_subscription_v1 FOR EACH STATEMENT EXECUTE FUNCTION core.retain_subject_original_v1();


--
-- Name: subject_cleanup_v1 subject_retention_watermark; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_retention_watermark BEFORE DELETE ON core.subject_cleanup_v1 FOR EACH ROW EXECUTE FUNCTION core.retain_subject_original_v1();


--
-- Name: subject_retention_domain subject_retention_watermark; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER subject_retention_watermark BEFORE DELETE ON core.subject_retention_domain FOR EACH ROW EXECUTE FUNCTION core.retain_subject_original_v1();


--
-- Name: history_event_consumer work_history_confirm_event; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER work_history_confirm_event AFTER DELETE OR UPDATE ON core.history_event_consumer FOR EACH ROW EXECUTE FUNCTION core.work_history_confirm_event();

ALTER TABLE core.history_event_consumer ENABLE ALWAYS TRIGGER work_history_confirm_event;


--
-- Name: history_work work_history_enroll; Type: TRIGGER; Schema: core; Owner: -
--

CREATE CONSTRAINT TRIGGER work_history_enroll AFTER INSERT ON core.history_work DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION core.work_history_enroll();

ALTER TABLE core.history_work ENABLE ALWAYS TRIGGER work_history_enroll;


--
-- Name: outbox work_history_event_change; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER work_history_event_change AFTER UPDATE ON core.outbox FOR EACH ROW EXECUTE FUNCTION core.work_history_event_change();

ALTER TABLE core.outbox ENABLE ALWAYS TRIGGER work_history_event_change;


--
-- Name: history_locator work_history_locator_delete; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER work_history_locator_delete AFTER DELETE ON core.history_locator FOR EACH ROW WHEN ((old.artifact_type = 'durable-work/v1'::text)) EXECUTE FUNCTION core.work_history_locator();

ALTER TABLE core.history_locator ENABLE ALWAYS TRIGGER work_history_locator_delete;


--
-- Name: history_locator work_history_locator_insert; Type: TRIGGER; Schema: core; Owner: -
--

CREATE CONSTRAINT TRIGGER work_history_locator_insert AFTER INSERT ON core.history_locator DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((new.artifact_type = 'durable-work/v1'::text)) EXECUTE FUNCTION core.work_history_locator();

ALTER TABLE core.history_locator ENABLE ALWAYS TRIGGER work_history_locator_insert;


--
-- Name: history_locator work_history_locator_update; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER work_history_locator_update AFTER UPDATE OF partition_no, account_id, account_route, artifact_type, locator, roles ON core.history_locator FOR EACH ROW WHEN (((old.artifact_type = 'durable-work/v1'::text) OR (new.artifact_type = 'durable-work/v1'::text))) EXECUTE FUNCTION core.work_history_locator();

ALTER TABLE core.history_locator ENABLE ALWAYS TRIGGER work_history_locator_update;


--
-- Name: work_history_coordinate work_history_preserve; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER work_history_preserve BEFORE INSERT OR DELETE OR UPDATE ON core.work_history_coordinate FOR EACH ROW EXECUTE FUNCTION core.work_history_preserve();

ALTER TABLE core.work_history_coordinate ENABLE ALWAYS TRIGGER work_history_preserve;


--
-- Name: work_history_installation work_history_preserve; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER work_history_preserve BEFORE INSERT OR DELETE OR UPDATE ON core.work_history_installation FOR EACH ROW EXECUTE FUNCTION core.work_history_preserve();

ALTER TABLE core.work_history_installation ENABLE ALWAYS TRIGGER work_history_preserve;


--
-- Name: work_history_original work_history_preserve; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER work_history_preserve BEFORE INSERT OR DELETE OR UPDATE ON core.work_history_original FOR EACH ROW EXECUTE FUNCTION core.work_history_preserve();

ALTER TABLE core.work_history_original ENABLE ALWAYS TRIGGER work_history_preserve;


--
-- Name: work_history_sdk work_history_preserve; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER work_history_preserve BEFORE INSERT OR DELETE OR UPDATE ON core.work_history_sdk FOR EACH ROW EXECUTE FUNCTION core.work_history_preserve();

ALTER TABLE core.work_history_sdk ENABLE ALWAYS TRIGGER work_history_preserve;


--
-- Name: work_history_unreceived work_history_preserve; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER work_history_preserve BEFORE INSERT OR DELETE OR UPDATE ON core.work_history_unreceived FOR EACH ROW EXECUTE FUNCTION core.work_history_preserve();

ALTER TABLE core.work_history_unreceived ENABLE ALWAYS TRIGGER work_history_preserve;


--
-- Name: work_history_coordinate work_history_preserve_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER work_history_preserve_truncate BEFORE TRUNCATE ON core.work_history_coordinate FOR EACH STATEMENT EXECUTE FUNCTION core.work_history_preserve();

ALTER TABLE core.work_history_coordinate ENABLE ALWAYS TRIGGER work_history_preserve_truncate;


--
-- Name: work_history_installation work_history_preserve_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER work_history_preserve_truncate BEFORE TRUNCATE ON core.work_history_installation FOR EACH STATEMENT EXECUTE FUNCTION core.work_history_preserve();

ALTER TABLE core.work_history_installation ENABLE ALWAYS TRIGGER work_history_preserve_truncate;


--
-- Name: work_history_original work_history_preserve_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER work_history_preserve_truncate BEFORE TRUNCATE ON core.work_history_original FOR EACH STATEMENT EXECUTE FUNCTION core.work_history_preserve();

ALTER TABLE core.work_history_original ENABLE ALWAYS TRIGGER work_history_preserve_truncate;


--
-- Name: work_history_sdk work_history_preserve_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER work_history_preserve_truncate BEFORE TRUNCATE ON core.work_history_sdk FOR EACH STATEMENT EXECUTE FUNCTION core.work_history_preserve();

ALTER TABLE core.work_history_sdk ENABLE ALWAYS TRIGGER work_history_preserve_truncate;


--
-- Name: work_history_unreceived work_history_preserve_truncate; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER work_history_preserve_truncate BEFORE TRUNCATE ON core.work_history_unreceived FOR EACH STATEMENT EXECUTE FUNCTION core.work_history_preserve();

ALTER TABLE core.work_history_unreceived ENABLE ALWAYS TRIGGER work_history_preserve_truncate;


--
-- Name: history_work work_history_watch; Type: TRIGGER; Schema: core; Owner: -
--

CREATE TRIGGER work_history_watch AFTER DELETE OR UPDATE ON core.history_work FOR EACH ROW EXECUTE FUNCTION core.work_history_watch();

ALTER TABLE core.history_work ENABLE ALWAYS TRIGGER work_history_watch;


--
-- Name: write_basis subject_retention_basis; Type: TRIGGER; Schema: editorial; Owner: -
--

CREATE TRIGGER subject_retention_basis BEFORE DELETE OR UPDATE OF partition_no, transaction_id, epoch, "position" ON editorial.write_basis FOR EACH ROW EXECUTE FUNCTION core.guard_subject_retention_v1('command');

ALTER TABLE editorial.write_basis ENABLE ALWAYS TRIGGER subject_retention_basis;


--
-- Name: write_basis subject_retention_truncate; Type: TRIGGER; Schema: editorial; Owner: -
--

CREATE TRIGGER subject_retention_truncate BEFORE TRUNCATE ON editorial.write_basis FOR EACH STATEMENT EXECUTE FUNCTION core.guard_subject_retention_v1();

ALTER TABLE editorial.write_basis ENABLE ALWAYS TRIGGER subject_retention_truncate;


--
-- Name: agent_identity_history_copy agent_identity_history_copy_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_history_copy
    ADD CONSTRAINT agent_identity_history_copy_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: agent_identity_history_copy agent_identity_history_copy_partition_no_source_route_sour_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_history_copy
    ADD CONSTRAINT agent_identity_history_copy_partition_no_source_route_sour_fkey FOREIGN KEY (partition_no, source_route, source_account_id, artifact_type, locator) REFERENCES core.history_locator(partition_no, account_route, account_id, artifact_type, locator);


--
-- Name: agent_identity_inventory agent_identity_inventory_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_inventory
    ADD CONSTRAINT agent_identity_inventory_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: agent_identity_inventory agent_identity_inventory_source_route_source_account_id_so_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_inventory
    ADD CONSTRAINT agent_identity_inventory_source_route_source_account_id_so_fkey FOREIGN KEY (source_route, source_account_id, source_direction, source_receipt_id) REFERENCES access.agent_identity_intent(route, account_id, direction, receipt_id);


--
-- Name: agent_identity_recovery_inventory agent_identity_recovery_inventory_source_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_recovery_inventory
    ADD CONSTRAINT agent_identity_recovery_inventory_source_fkey FOREIGN KEY (source_route, source_account_id, source_direction, source_receipt_id) REFERENCES access.agent_identity_recovery(route, account_id, direction, receipt_id);


--
-- Name: agent_identity_sdk_obligation agent_identity_sdk_obligation_partition_no_source_route_so_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_sdk_obligation
    ADD CONSTRAINT agent_identity_sdk_obligation_partition_no_source_route_so_fkey FOREIGN KEY (partition_no, source_route, source_account_id, source_direction, source_receipt_id) REFERENCES core.agent_identity_inventory(partition_no, source_route, source_account_id, source_direction, source_receipt_id);


--
-- Name: agent_identity_work_source agent_identity_work_source_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.agent_identity_work_source
    ADD CONSTRAINT agent_identity_work_source_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: consumer_checkpoint consumer_checkpoint_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.consumer_checkpoint
    ADD CONSTRAINT consumer_checkpoint_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: history_event_consumer history_event_consumer_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_event_consumer
    ADD CONSTRAINT history_event_consumer_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: history_family_coverage history_family_coverage_account_route_account_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_family_coverage
    ADD CONSTRAINT history_family_coverage_account_route_account_id_fkey FOREIGN KEY (account_route, account_id) REFERENCES access.erasure(route, account_id);


--
-- Name: history_family_coverage history_family_coverage_family_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_family_coverage
    ADD CONSTRAINT history_family_coverage_family_fkey FOREIGN KEY (family) REFERENCES core.history_family_definition(family);


--
-- Name: history_family_enrollment history_family_enrollment_account_route_account_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_family_enrollment
    ADD CONSTRAINT history_family_enrollment_account_route_account_id_fkey FOREIGN KEY (account_route, account_id) REFERENCES access.erasure(route, account_id);


--
-- Name: history_family_enrollment history_family_enrollment_family_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_family_enrollment
    ADD CONSTRAINT history_family_enrollment_family_fkey FOREIGN KEY (family) REFERENCES core.history_family_definition(family);


--
-- Name: history_family_enrollment history_family_enrollment_partition_no_account_route_accou_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_family_enrollment
    ADD CONSTRAINT history_family_enrollment_partition_no_account_route_accou_fkey FOREIGN KEY (partition_no, account_route, account_id) REFERENCES core.history_seal(partition_no, account_route, account_id);


--
-- Name: history_family_enrollment history_family_enrollment_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_family_enrollment
    ADD CONSTRAINT history_family_enrollment_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: history_family_fence history_family_fence_account_route_account_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_family_fence
    ADD CONSTRAINT history_family_fence_account_route_account_id_fkey FOREIGN KEY (account_route, account_id) REFERENCES access.erasure(route, account_id);


--
-- Name: history_locator history_locator_account_route_proof_barrier_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_locator
    ADD CONSTRAINT history_locator_account_route_proof_barrier_fkey FOREIGN KEY (account_route, proof_barrier) REFERENCES access.erasure(route, account_id);


--
-- Name: history_locator history_locator_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_locator
    ADD CONSTRAINT history_locator_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: history_progress history_progress_account_route_barrier_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_progress
    ADD CONSTRAINT history_progress_account_route_barrier_id_fkey FOREIGN KEY (account_route, barrier_id) REFERENCES access.erasure(route, account_id);


--
-- Name: history_progress history_progress_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_progress
    ADD CONSTRAINT history_progress_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: history_receiving_proof history_receiving_proof_partition_no_account_route_account_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_receiving_proof
    ADD CONSTRAINT history_receiving_proof_partition_no_account_route_account_fkey FOREIGN KEY (partition_no, account_route, account_id, artifact_type, locator) REFERENCES core.history_locator(partition_no, account_route, account_id, artifact_type, locator);


--
-- Name: history_receiving_proof history_receiving_proof_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_receiving_proof
    ADD CONSTRAINT history_receiving_proof_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: history_seal history_seal_account_route_barrier_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_seal
    ADD CONSTRAINT history_seal_account_route_barrier_id_fkey FOREIGN KEY (account_route, barrier_id) REFERENCES access.erasure(route, account_id);


--
-- Name: history_seal history_seal_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_seal
    ADD CONSTRAINT history_seal_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: history_work history_work_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.history_work
    ADD CONSTRAINT history_work_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: identity_history_allocation identity_history_allocation_original_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.identity_history_allocation
    ADD CONSTRAINT identity_history_allocation_original_id_fkey FOREIGN KEY (original_id) REFERENCES core.identity_history_original(original_id);


--
-- Name: local_history_work local_history_work_job_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.local_history_work
    ADD CONSTRAINT local_history_work_job_id_fkey FOREIGN KEY (job_id) REFERENCES core.preference_history_job(job_id);


--
-- Name: local_history_work local_history_work_selected_original_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.local_history_work
    ADD CONSTRAINT local_history_work_selected_original_id_fkey FOREIGN KEY (selected_original_id) REFERENCES core.identity_history_allocation(original_id);


--
-- Name: operational_work_episode operational_work_episode_partition_no_custody_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_episode
    ADD CONSTRAINT operational_work_episode_partition_no_custody_id_fkey FOREIGN KEY (partition_no, custody_id) REFERENCES core.operational_work_original(partition_no, custody_id);


--
-- Name: operational_work_head operational_work_head_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_head
    ADD CONSTRAINT operational_work_head_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: operational_work_mapping operational_work_mapping_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_mapping
    ADD CONSTRAINT operational_work_mapping_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: operational_work_original operational_work_original_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_original
    ADD CONSTRAINT operational_work_original_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: operational_work_selected_continuation operational_work_selected_con_partition_no_parent_workflow_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_selected_continuation
    ADD CONSTRAINT operational_work_selected_con_partition_no_parent_workflow_fkey FOREIGN KEY (partition_no, parent_workflow_id, parent_function_id) REFERENCES core.operational_work_selection(partition_no, workflow_id, function_id);


--
-- Name: operational_work_selected_continuation operational_work_selected_continua_partition_no_custody_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_selected_continuation
    ADD CONSTRAINT operational_work_selected_continua_partition_no_custody_id_fkey FOREIGN KEY (partition_no, custody_id) REFERENCES core.operational_work_original(partition_no, custody_id);


--
-- Name: operational_work_selection operational_work_selection_partition_no_custody_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_selection
    ADD CONSTRAINT operational_work_selection_partition_no_custody_id_fkey FOREIGN KEY (partition_no, custody_id) REFERENCES core.operational_work_original(partition_no, custody_id);


--
-- Name: operational_work_selection operational_work_selection_partition_no_route_owner_accoun_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.operational_work_selection
    ADD CONSTRAINT operational_work_selection_partition_no_route_owner_accoun_fkey FOREIGN KEY (partition_no, route, owner_account_id, collection_id, episode_id) REFERENCES core.operational_work_episode(partition_no, route, owner_account_id, collection_id, episode_id);


--
-- Name: outbox outbox_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.outbox
    ADD CONSTRAINT outbox_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: preference_history_job preference_history_job_account_route_barrier_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.preference_history_job
    ADD CONSTRAINT preference_history_job_account_route_barrier_id_fkey FOREIGN KEY (account_route, barrier_id) REFERENCES access.erasure(route, account_id);


--
-- Name: preference_history_job preference_history_job_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.preference_history_job
    ADD CONSTRAINT preference_history_job_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: publication_authority_epoch publication_authority_epoch_home_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.publication_authority_epoch
    ADD CONSTRAINT publication_authority_epoch_home_no_fkey FOREIGN KEY (home_no) REFERENCES core.partition(partition_no);


--
-- Name: publisher_operation publisher_operation_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.publisher_operation
    ADD CONSTRAINT publisher_operation_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: receipt receipt_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.receipt
    ADD CONSTRAINT receipt_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: record_history_locator record_history_locator_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.record_history_locator
    ADD CONSTRAINT record_history_locator_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: record_history_purge record_history_purge_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.record_history_purge
    ADD CONSTRAINT record_history_purge_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: record_history_purge_set record_history_purge_set_source_key_deletion_generation_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.record_history_purge_set
    ADD CONSTRAINT record_history_purge_set_source_key_deletion_generation_fkey FOREIGN KEY (source_key, deletion_generation) REFERENCES core.record_history_purge(source_key, deletion_generation);


--
-- Name: record_history_source_set_copy record_history_source_set_copy_partition_no_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.record_history_source_set_copy
    ADD CONSTRAINT record_history_source_set_copy_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: record_history_source_set record_history_source_set_source_partition_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.record_history_source_set
    ADD CONSTRAINT record_history_source_set_source_partition_fkey FOREIGN KEY (source_partition) REFERENCES core.partition(partition_no);


--
-- Name: subject_retention_page_v1 subject_retention_page_v1_birth_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.subject_retention_page_v1
    ADD CONSTRAINT subject_retention_page_v1_birth_fkey FOREIGN KEY (birth) REFERENCES core.subject_subscription_v1(birth);


--
-- Name: subject_subscription_key_v1 subject_subscription_key_v1_birth_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.subject_subscription_key_v1
    ADD CONSTRAINT subject_subscription_key_v1_birth_fkey FOREIGN KEY (birth) REFERENCES core.subject_subscription_v1(birth);


--
-- Name: work_history_unreceived work_history_unreceived_partition_no_work_id_fkey; Type: FK CONSTRAINT; Schema: core; Owner: -
--

ALTER TABLE ONLY core.work_history_unreceived
    ADD CONSTRAINT work_history_unreceived_partition_no_work_id_fkey FOREIGN KEY (partition_no, work_id) REFERENCES core.work_history_original(partition_no, work_id);


--
-- Name: write_basis write_basis_partition_no_fkey; Type: FK CONSTRAINT; Schema: editorial; Owner: -
--

ALTER TABLE ONLY editorial.write_basis
    ADD CONSTRAINT write_basis_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- PostgreSQL database dump complete
--


