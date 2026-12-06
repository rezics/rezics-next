-- migrate:up
ALTER TABLE search.discovery_rank_birth ADD COLUMN population_finalized boolean NOT NULL DEFAULT false;
UPDATE search.discovery_rank_birth SET population_finalized=true WHERE ready_witness IS NOT NULL;
ALTER TABLE search.discovery_rank_birth ADD CHECK (
  (NOT population_finalized OR primary_witness IS NOT NULL) AND
  (ready_witness IS NULL OR population_finalized)
);

CREATE FUNCTION search.reopen_discovery_rank_population() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- A pending qualification must follow a new all-owner finalization after repair.
  UPDATE search.discovery_rank_birth SET population_finalized=false
  WHERE (partition_no,prefix,generation,index_uuid,allocation)=
    (OLD.partition_no,OLD.prefix,OLD.generation,OLD.index_uuid,OLD.incarnation)
    AND population_finalized AND ready_witness IS NULL;
  RETURN NULL;
END $$;

CREATE TRIGGER reopen_discovery_rank_population
AFTER UPDATE OF state,capability,index_uuid,incarnation ON search.discovery_generation
FOR EACH ROW WHEN (OLD.state IN ('ready','active','retiring') AND (
  NEW.state NOT IN ('ready','active','retiring')
  OR (NEW.capability,NEW.index_uuid,NEW.incarnation) IS DISTINCT FROM (OLD.capability,OLD.index_uuid,OLD.incarnation)
)) EXECUTE FUNCTION search.reopen_discovery_rank_population();
ALTER TABLE search.discovery_generation ENABLE ALWAYS TRIGGER reopen_discovery_rank_population;

-- migrate:down
DROP TRIGGER reopen_discovery_rank_population ON search.discovery_generation;
DROP FUNCTION search.reopen_discovery_rank_population();
ALTER TABLE search.discovery_rank_birth DROP COLUMN population_finalized;
