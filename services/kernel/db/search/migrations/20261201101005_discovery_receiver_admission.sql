-- migrate:up
ALTER TABLE search.discovery_replacement ADD COLUMN receiver_receipt text;

CREATE FUNCTION search.lock_discovery_receiver_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE before_registration text; after_registration text;
BEGIN
  IF TG_OP<>'INSERT' AND OLD.partition_no=0 THEN
    IF TG_TABLE_NAME='public_filter_registration' THEN before_registration:=OLD.id;
    ELSIF TG_TABLE_NAME='public_filter_execution' THEN
      SELECT registration INTO before_registration FROM search.public_filter_observation o
      WHERE (o.partition_no,o.observation)=(OLD.partition_no,OLD.observation);
    ELSIF TG_TABLE_NAME='public_filter_bootstrap' THEN
      SELECT registration INTO before_registration FROM search.public_filter_observation o
      WHERE (o.partition_no,o.observation)=(OLD.partition_no,OLD.queried);
    ELSIF TG_TABLE_NAME='public_filter_repair_step' THEN
      IF OLD.complete THEN
        SELECT o.registration INTO before_registration FROM semantic.public_filter_bootstrap b
        JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(b.partition_no,b.queried)
        WHERE (b.partition_no,b.bootstrap)=(OLD.partition_no,OLD.bootstrap);
      END IF;
    ELSE before_registration:=OLD.registration;
    END IF;
  END IF;
  IF TG_OP<>'DELETE' AND NEW.partition_no=0 THEN
    IF TG_TABLE_NAME='public_filter_registration' THEN after_registration:=NEW.id;
    ELSIF TG_TABLE_NAME='public_filter_execution' THEN
      SELECT registration INTO after_registration FROM search.public_filter_observation o
      WHERE (o.partition_no,o.observation)=(NEW.partition_no,NEW.observation);
    ELSIF TG_TABLE_NAME='public_filter_bootstrap' THEN
      SELECT registration INTO after_registration FROM search.public_filter_observation o
      WHERE (o.partition_no,o.observation)=(NEW.partition_no,NEW.queried);
    ELSIF TG_TABLE_NAME='public_filter_repair_step' THEN
      IF NEW.complete THEN
        SELECT o.registration INTO after_registration FROM semantic.public_filter_bootstrap b
        JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(b.partition_no,b.queried)
        WHERE (b.partition_no,b.bootstrap)=(NEW.partition_no,NEW.bootstrap);
      END IF;
    ELSE after_registration:=NEW.registration;
    END IF;
  END IF;
  IF before_registration IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock_shared(hashtextextended('search.discovery-receiver:'||before_registration,0));
  END IF;
  IF after_registration IS NOT NULL AND after_registration IS DISTINCT FROM before_registration THEN
    PERFORM pg_advisory_xact_lock_shared(hashtextextended('search.discovery-receiver:'||after_registration,0));
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER discovery_receiver_home
AFTER INSERT OR DELETE OR UPDATE ON search.public_filter_coverage_home
FOR EACH ROW EXECUTE FUNCTION search.lock_discovery_receiver_change();

CREATE TRIGGER discovery_receiver_baseline
AFTER INSERT OR DELETE OR UPDATE ON search.public_filter_coverage_baseline
FOR EACH ROW EXECUTE FUNCTION search.lock_discovery_receiver_change();

CREATE TRIGGER discovery_receiver_preparation
AFTER INSERT OR DELETE OR UPDATE ON search.public_filter_coverage_preparation
FOR EACH ROW EXECUTE FUNCTION search.lock_discovery_receiver_change();

CREATE TRIGGER discovery_receiver_registration
AFTER INSERT OR DELETE OR UPDATE OF partition_no,id,physical_target,consumer,state,coverage_generation
ON search.public_filter_registration FOR EACH ROW EXECUTE FUNCTION search.lock_discovery_receiver_change();

CREATE TRIGGER discovery_receiver_observation
AFTER INSERT OR DELETE OR UPDATE OF partition_no,observation,registration,state,consumer_bootstrap,queried
ON search.public_filter_observation FOR EACH ROW EXECUTE FUNCTION search.lock_discovery_receiver_change();

CREATE TRIGGER discovery_receiver_execution
AFTER INSERT OR DELETE OR UPDATE OF partition_no,observation,id,repair_settlement
ON search.public_filter_execution FOR EACH ROW EXECUTE FUNCTION search.lock_discovery_receiver_change();

CREATE TRIGGER discovery_receiver_bootstrap
AFTER INSERT OR DELETE OR UPDATE OF state,queried,owner_epoch,coverage_generation,coverage_root,coverage_sealed,
  account_after,coverage_after,publication_job,coverage_publication,read_definition,consumer,snapshot_kind
ON semantic.public_filter_bootstrap FOR EACH ROW EXECUTE FUNCTION search.lock_discovery_receiver_change();

CREATE TRIGGER discovery_receiver_terminal_step
AFTER INSERT OR DELETE OR UPDATE OF ack_after,verified_root,verified_next
ON semantic.public_filter_repair_step FOR EACH ROW EXECUTE FUNCTION search.lock_discovery_receiver_change();

-- migrate:down
DROP TRIGGER discovery_receiver_terminal_step ON semantic.public_filter_repair_step;
DROP TRIGGER discovery_receiver_bootstrap ON semantic.public_filter_bootstrap;
DROP TRIGGER discovery_receiver_execution ON search.public_filter_execution;
DROP TRIGGER discovery_receiver_observation ON search.public_filter_observation;
DROP TRIGGER discovery_receiver_registration ON search.public_filter_registration;
DROP TRIGGER discovery_receiver_preparation ON search.public_filter_coverage_preparation;
DROP TRIGGER discovery_receiver_baseline ON search.public_filter_coverage_baseline;
DROP TRIGGER discovery_receiver_home ON search.public_filter_coverage_home;
DROP FUNCTION search.lock_discovery_receiver_change();
ALTER TABLE search.discovery_replacement DROP COLUMN receiver_receipt;
