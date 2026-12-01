-- migrate:up
CREATE TABLE search.discovery_privacy_revision (
  home integer PRIMARY KEY CHECK (home BETWEEN 0 AND 4095),
  revision bigint NOT NULL CHECK (revision > 0)
);

ALTER TABLE search.discovery_replacement
  ADD COLUMN privacy_revision numeric CHECK (privacy_revision >= 0);

CREATE FUNCTION search.advance_discovery_privacy_revision() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE home_no integer;
BEGIN
  IF TG_TABLE_NAME='public_filter_privacy_pending' THEN
    IF TG_OP='DELETE' THEN
      IF NOT OLD.live THEN RETURN NULL; END IF;
    ELSE
      IF NOT NEW.live THEN RETURN NULL; END IF;
      IF TG_OP='UPDATE' AND OLD.live AND
         (OLD.partition_no,OLD.input_key,OLD.owner_epoch,OLD.through_position,OLD.enqueue_revision,
          OLD.native_revision,OLD.native_claim_revision) IS NOT DISTINCT FROM
         (NEW.partition_no,NEW.input_key,NEW.owner_epoch,NEW.through_position,NEW.enqueue_revision,
          NEW.native_revision,NEW.native_claim_revision) THEN RETURN NULL; END IF;
    END IF;
  ELSIF TG_OP='UPDATE' AND
    (OLD.partition_no,OLD.position,OLD.owner_epoch,OLD.population_fenced) IS NOT DISTINCT FROM
    (NEW.partition_no,NEW.position,NEW.owner_epoch,NEW.population_fenced) THEN RETURN NULL;
  END IF;
  home_no := CASE WHEN TG_OP='DELETE' THEN OLD.partition_no ELSE NEW.partition_no END;
  PERFORM pg_advisory_xact_lock_shared(hashtextextended('search.discovery-privacy:0',0));
  INSERT INTO search.discovery_privacy_revision AS r(home,revision) VALUES (home_no,1)
  ON CONFLICT (home) DO UPDATE SET revision=r.revision+1;
  RETURN NULL;
END $$;

CREATE TRIGGER discovery_replacement_privacy_head
AFTER INSERT OR DELETE OR UPDATE OF partition_no,position,owner_epoch,population_fenced
ON semantic.public_filter_privacy_head FOR EACH ROW EXECUTE FUNCTION search.advance_discovery_privacy_revision();

CREATE TRIGGER discovery_replacement_privacy_pending
AFTER INSERT OR DELETE OR UPDATE OF partition_no,input_key,owner_epoch,through_position,enqueue_revision,native_revision,native_claim_revision,live
ON semantic.public_filter_privacy_pending FOR EACH ROW EXECUTE FUNCTION search.advance_discovery_privacy_revision();

-- migrate:down
DROP TRIGGER discovery_replacement_privacy_pending ON semantic.public_filter_privacy_pending;
DROP TRIGGER discovery_replacement_privacy_head ON semantic.public_filter_privacy_head;
DROP FUNCTION search.advance_discovery_privacy_revision();
ALTER TABLE search.discovery_replacement DROP COLUMN privacy_revision;
DROP TABLE search.discovery_privacy_revision;
