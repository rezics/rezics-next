-- migrate:up
CREATE OR REPLACE FUNCTION semantic.capture_copy_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r record; existing_key bigint;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 -- The candidate key is used only to attach incoming roles. Each native
 -- ON CONFLICT keeps the stored key, and deferred capture still runs for
 -- both the native basis and any later inherited roles.
 IF NEW.erasure_roles='[]'::jsonb THEN RETURN NEW; END IF;
 -- BEFORE INSERT also runs for ON CONFLICT. Use the exact receiving native key, never the discarded sequence value.
 IF TG_OP='INSERT' THEN
  IF TG_TABLE_NAME='inbound_link' THEN
   SELECT erasure_key INTO existing_key FROM semantic.inbound_link x WHERE x.route=NEW.route AND x.subject_id=NEW.subject_id
    AND x.context_id=NEW.context_id AND x.property=NEW.property AND x.source_subject_id=NEW.source_subject_id
    AND x.statement_id=NEW.statement_id AND x.filter_value=NEW.filter_value;
  ELSE
   SELECT erasure_key INTO existing_key FROM semantic.outbound_link x WHERE x.route=NEW.route AND x.subject_id=NEW.subject_id
    AND x.context_id=NEW.context_id AND x.property=NEW.property AND x.statement_id=NEW.statement_id AND x.filter_value=NEW.filter_value AND x.order_key=NEW.order_key AND x.target_subject_id=NEW.target_subject_id;
  END IF;
  IF existing_key IS NOT NULL THEN NEW.erasure_key:=existing_key; END IF;
 END IF;
 FOR r IN SELECT * FROM jsonb_to_recordset(NEW.erasure_roles) AS x(account_id uuid,role text) LOOP
  INSERT INTO semantic.erasure_copy_role(partition_no,store,record_key,transaction_id,account_id,role) VALUES(NEW.route/16,TG_TABLE_NAME,NEW.erasure_key,NEW.recorded_transaction_id,r.account_id,r.role) ON CONFLICT DO NOTHING;
 END LOOP;
 NEW.erasure_roles:='[]';
 RETURN NEW;
END; $$;

-- migrate:down
CREATE OR REPLACE FUNCTION semantic.capture_copy_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r record; existing_key bigint;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 -- BEFORE INSERT also runs for ON CONFLICT. Use the exact receiving native key, never the discarded sequence value.
 IF TG_OP='INSERT' THEN
  IF TG_TABLE_NAME='inbound_link' THEN
   SELECT erasure_key INTO existing_key FROM semantic.inbound_link x WHERE x.route=NEW.route AND x.subject_id=NEW.subject_id
    AND x.context_id=NEW.context_id AND x.property=NEW.property AND x.source_subject_id=NEW.source_subject_id
    AND x.statement_id=NEW.statement_id AND x.filter_value=NEW.filter_value;
  ELSE
   SELECT erasure_key INTO existing_key FROM semantic.outbound_link x WHERE x.route=NEW.route AND x.subject_id=NEW.subject_id
    AND x.context_id=NEW.context_id AND x.property=NEW.property AND x.statement_id=NEW.statement_id AND x.filter_value=NEW.filter_value AND x.order_key=NEW.order_key AND x.target_subject_id=NEW.target_subject_id;
  END IF;
  IF existing_key IS NOT NULL THEN NEW.erasure_key:=existing_key; END IF;
 END IF;
 FOR r IN SELECT * FROM jsonb_to_recordset(NEW.erasure_roles) AS x(account_id uuid,role text) LOOP
  INSERT INTO semantic.erasure_copy_role(partition_no,store,record_key,transaction_id,account_id,role) VALUES(NEW.route/16,TG_TABLE_NAME,NEW.erasure_key,NEW.recorded_transaction_id,r.account_id,r.role) ON CONFLICT DO NOTHING;
 END LOOP;
 NEW.erasure_roles:='[]';
 RETURN NEW;
END; $$;
