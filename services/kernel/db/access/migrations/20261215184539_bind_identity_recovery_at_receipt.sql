-- migrate:up
-- The command fence creates the exact receipt while advancing its own home.
CREATE OR REPLACE FUNCTION core.agent_identity_recovery_inventory_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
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

-- Inspect the event count on the outbox row. No local counter shadows that column.
CREATE OR REPLACE FUNCTION core.validate_agent_identity_recovery_inventory() RETURNS trigger
LANGUAGE plpgsql AS $$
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

-- migrate:down
CREATE OR REPLACE FUNCTION core.validate_agent_identity_recovery_inventory() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE i core.agent_identity_recovery_inventory; a access.agent_identity_recovery; r core.receipt;
 expected_receipt bytea; expected_event bytea; c core.agent_identity_history_copy; n integer:=0;
 actual_accounts jsonb; role_count integer; event_count integer;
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

CREATE OR REPLACE FUNCTION core.agent_identity_recovery_inventory_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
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
       AND p.position=NEW.recovery_position-1 AND d.generation=NEW.domain_generation FOR SHARE OF p,d;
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
