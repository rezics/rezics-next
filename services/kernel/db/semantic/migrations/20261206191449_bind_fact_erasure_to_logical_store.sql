-- migrate:up
-- A deferred row trigger receives the row's physical relation. Fact owns one logical
-- store across all routes; the unattached tables retain their existing store names.
CREATE OR REPLACE FUNCTION semantic.capture_erasure_source_removal() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
 native_home integer;
 native_tx uuid;
 source_store text := coalesce(TG_ARGV[0],TG_TABLE_NAME);
BEGIN
 IF source_store='release_composite' THEN native_home:=OLD.extension_route/16;
 ELSIF source_store LIKE 'identity_epoch_%' AND source_store NOT IN ('identity_epoch_mapping','identity_epoch_home_gate') THEN native_home:=OLD.partition_no;
 ELSE native_home:=OLD.route/16;
 END IF;
 SELECT b.transaction_id INTO native_tx FROM core.partition p JOIN editorial.write_basis b
 ON b.partition_no=p.partition_no AND b.position=p.position
 WHERE p.partition_no=native_home AND b.xmin::text=pg_current_xact_id()::text;
 IF native_tx IS NULL THEN
  SELECT n.transaction_id INTO native_tx FROM core.partition p JOIN semantic.identity_epoch_native_commit n
  ON n.partition_no=p.partition_no AND n.position=p.position
  WHERE p.partition_no=native_home AND n.xmin::text=pg_current_xact_id()::text;
 END IF;
 IF native_tx IS NULL THEN
  SELECT c.transaction_id INTO native_tx FROM core.partition p JOIN semantic.erasure_source_commit c
  ON c.partition_no=p.partition_no AND c.position=p.position
  WHERE p.partition_no=native_home AND c.xmin::text=pg_current_xact_id()::text;
 END IF;
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN OLD; END IF;
 IF native_tx IS NULL THEN RAISE EXCEPTION 'Semantic source removal requires native command custody' USING ERRCODE='23514'; END IF;
 INSERT INTO semantic.erasure_source_commit(partition_no,transaction_id,epoch,position)
 SELECT native_home,native_tx,epoch,position FROM core.partition WHERE partition_no=native_home
 ON CONFLICT DO NOTHING;
 INSERT INTO semantic.erasure_source_disposition(partition_no,store,record_key,disposition,transaction_id)
 VALUES(native_home,source_store,OLD.erasure_key,'removed',native_tx)
 ON CONFLICT(partition_no,store,record_key) DO UPDATE SET disposition=EXCLUDED.disposition,transaction_id=EXCLUDED.transaction_id,native_xmin=NULL;
 RETURN OLD;
END; $$;

DROP TRIGGER erasure_source_removed ON semantic.fact;
CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.fact
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal('fact');

CREATE OR REPLACE FUNCTION semantic.prevent_fact_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP IN ('UPDATE','DELETE') AND semantic.erasure_mutation_allowed('fact',OLD.route,OLD.erasure_key) THEN
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF NEW.operation='retract' AND NEW.body='{}'::jsonb AND NEW.release IS NULL
   AND (to_jsonb(NEW)-ARRAY['operation','body','release'])=(to_jsonb(OLD)-ARRAY['operation','body','release']) THEN RETURN NEW; END IF;
 END IF;
 IF TG_OP='UPDATE' AND semantic.record_retention_mutation_allowed('fact',OLD.route,OLD.erasure_key)
  AND NEW.operation='retract' AND NEW.body='{}'::jsonb AND NEW.release IS NULL
  AND (to_jsonb(NEW)-ARRAY['operation','body','release'])=(to_jsonb(OLD)-ARRAY['operation','body','release']) THEN RETURN NEW; END IF;
 IF TG_OP='DELETE' AND OLD.kind='label' AND EXISTS(SELECT 1 FROM semantic.account_agent_subject a
  WHERE a.agent_id=OLD.subject_id AND a.account_route=OLD.route) THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'Semantic revisions are immutable' USING ERRCODE='23514';
END; $$;

-- Keep the home-first index probe used by concurrent Source writes. Raw route bounds
-- allow partition pruning independently of that expression index.
DO $migration$
DECLARE
  definition text := pg_get_functiondef('semantic.capture_erasure_source_record()'::regprocedure);
  prior constant text := 'FROM semantic.fact r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no;';
  revised constant text := 'FROM semantic.fact r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no AND r.route>=NEW.partition_no*16 AND r.route<(NEW.partition_no+1)*16;';
BEGIN
  IF strpos(definition,prior)=0 THEN RAISE EXCEPTION 'Missing native Fact Source lookup'; END IF;
  EXECUTE replace(definition,prior,revised);
END; $migration$;

-- migrate:down
DO $migration$
DECLARE
  definition text := pg_get_functiondef('semantic.capture_erasure_source_record()'::regprocedure);
  prior constant text := 'FROM semantic.fact r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no AND r.route>=NEW.partition_no*16 AND r.route<(NEW.partition_no+1)*16;';
  revised constant text := 'FROM semantic.fact r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no;';
BEGIN
  IF strpos(definition,prior)=0 THEN RAISE EXCEPTION 'Missing native Fact Source lookup'; END IF;
  EXECUTE replace(definition,prior,revised);
END; $migration$;

CREATE OR REPLACE FUNCTION semantic.prevent_fact_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP IN ('UPDATE','DELETE') AND semantic.erasure_mutation_allowed(TG_TABLE_NAME,OLD.route,OLD.erasure_key) THEN
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF NEW.operation='retract' AND NEW.body='{}'::jsonb AND NEW.release IS NULL
   AND (to_jsonb(NEW)-ARRAY['operation','body','release'])=(to_jsonb(OLD)-ARRAY['operation','body','release']) THEN RETURN NEW; END IF;
 END IF;
 IF TG_OP='UPDATE' AND semantic.record_retention_mutation_allowed(TG_TABLE_NAME,OLD.route,OLD.erasure_key)
  AND NEW.operation='retract' AND NEW.body='{}'::jsonb AND NEW.release IS NULL
  AND (to_jsonb(NEW)-ARRAY['operation','body','release'])=(to_jsonb(OLD)-ARRAY['operation','body','release']) THEN RETURN NEW; END IF;
 IF TG_OP='DELETE' AND OLD.kind='label' AND EXISTS(SELECT 1 FROM semantic.account_agent_subject a
  WHERE a.agent_id=OLD.subject_id AND a.account_route=OLD.route) THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'Semantic revisions are immutable' USING ERRCODE='23514';
END; $$;

DROP TRIGGER erasure_source_removed ON semantic.fact;
CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.fact
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE OR REPLACE FUNCTION semantic.capture_erasure_source_removal() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_home integer; native_tx uuid;
BEGIN
 IF TG_TABLE_NAME='release_composite' THEN native_home:=OLD.extension_route/16;
 ELSIF TG_TABLE_NAME LIKE 'identity_epoch_%' AND TG_TABLE_NAME NOT IN ('identity_epoch_mapping','identity_epoch_home_gate') THEN native_home:=OLD.partition_no;
 ELSE native_home:=OLD.route/16;
 END IF;
 SELECT b.transaction_id INTO native_tx FROM core.partition p JOIN editorial.write_basis b
 ON b.partition_no=p.partition_no AND b.position=p.position
 WHERE p.partition_no=native_home AND b.xmin::text=pg_current_xact_id()::text;
 IF native_tx IS NULL THEN
  SELECT n.transaction_id INTO native_tx FROM core.partition p JOIN semantic.identity_epoch_native_commit n
  ON n.partition_no=p.partition_no AND n.position=p.position
  WHERE p.partition_no=native_home AND n.xmin::text=pg_current_xact_id()::text;
 END IF;
 IF native_tx IS NULL THEN
  SELECT c.transaction_id INTO native_tx FROM core.partition p JOIN semantic.erasure_source_commit c
  ON c.partition_no=p.partition_no AND c.position=p.position
  WHERE p.partition_no=native_home AND c.xmin::text=pg_current_xact_id()::text;
 END IF;
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN OLD; END IF;
 IF native_tx IS NULL THEN RAISE EXCEPTION 'Semantic source removal requires native command custody' USING ERRCODE='23514'; END IF;
 INSERT INTO semantic.erasure_source_commit(partition_no,transaction_id,epoch,position)
 SELECT native_home,native_tx,epoch,position FROM core.partition WHERE partition_no=native_home
 ON CONFLICT DO NOTHING;
 INSERT INTO semantic.erasure_source_disposition(partition_no,store,record_key,disposition,transaction_id)
 VALUES(native_home,TG_TABLE_NAME,OLD.erasure_key,'removed',native_tx)
 ON CONFLICT(partition_no,store,record_key) DO UPDATE SET disposition=EXCLUDED.disposition,transaction_id=EXCLUDED.transaction_id,native_xmin=NULL;
 RETURN OLD;
END; $$;
