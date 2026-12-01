-- migrate:up
CREATE FUNCTION search.lock_discovery_repair_retention_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE prior_observation text; next_observation text; prior_registration text; next_registration text;
BEGIN
  IF TG_TABLE_NAME='public_filter_home_enrollment' THEN
    IF OLD.registration_partition=0 THEN prior_registration:=OLD.registration; END IF;
    IF TG_OP='UPDATE' AND NEW.registration_partition=0 THEN next_registration:=NEW.registration; END IF;
    IF prior_registration IS NOT NULL THEN
      PERFORM pg_advisory_xact_lock_shared(hashtextextended('search.discovery-receiver:'||prior_registration,0));
    END IF;
    IF next_registration IS NOT NULL AND next_registration IS DISTINCT FROM prior_registration THEN
      PERFORM pg_advisory_xact_lock_shared(hashtextextended('search.discovery-receiver:'||next_registration,0));
    END IF;
    RETURN NULL;
  END IF;
  IF OLD.partition_no=0 THEN prior_observation:=OLD.observation; END IF;
  IF TG_OP='UPDATE' AND NEW.partition_no=0 THEN next_observation:=NEW.observation; END IF;
  PERFORM pg_advisory_xact_lock_shared(hashtextextended('search.discovery-receiver:'||r.registration,0))
  FROM (SELECT DISTINCT o.registration FROM search.public_filter_observation o
    WHERE o.partition_no=0 AND o.observation IN (prior_observation,next_observation)) r;
  RETURN NULL;
END $$;

CREATE TRIGGER discovery_receiver_repair_retention
AFTER DELETE OR UPDATE OF partition_no,observation,execution,evidence_revision ON search.public_filter_repair_verification
FOR EACH ROW EXECUTE FUNCTION search.lock_discovery_repair_retention_change();

CREATE TRIGGER discovery_receiver_enrollment_retention
AFTER DELETE OR UPDATE OF partition_no,bootstrap,registration_partition,registration,read_definition,owner_epoch,
  source_position,native_revision,native_claim_revision,complete,creation_position,native_enqueue_revision,receipt,creation_consumer
ON semantic.public_filter_home_enrollment FOR EACH ROW EXECUTE FUNCTION search.lock_discovery_repair_retention_change();

-- migrate:down
DROP TRIGGER discovery_receiver_enrollment_retention ON semantic.public_filter_home_enrollment;
DROP TRIGGER discovery_receiver_repair_retention ON search.public_filter_repair_verification;
DROP FUNCTION search.lock_discovery_repair_retention_change();
