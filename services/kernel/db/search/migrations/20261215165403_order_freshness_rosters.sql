-- migrate:up
LOCK TABLE core.consumer_checkpoint IN SHARE ROW EXCLUSIVE MODE;
DROP TRIGGER freshness_position ON core.consumer_checkpoint;

-- Registration publishes the consumer value but leaves pending heads to the
-- first advance. Retirement only withdraws this consumer's position.
CREATE OR REPLACE FUNCTION search.group_freshness_checkpoint() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.position>0 AND starts_with(NEW.consumer,'search_') THEN
      INSERT INTO search.freshness_positions(consumer,shard,positions)
        VALUES (NEW.consumer,NEW.partition_no,jsonb_build_object(NEW.partition_no,NEW.position))
        ON CONFLICT (consumer,shard) DO UPDATE SET positions=EXCLUDED.positions;
      PERFORM search.write_freshness_slot(NEW.consumer,NEW.partition_no,NEW.position);
    END IF;
  ELSIF OLD.position>0 AND starts_with(OLD.consumer,'search_') THEN
    DELETE FROM search.freshness_positions WHERE consumer=OLD.consumer AND shard=OLD.partition_no;
    PERFORM search.write_freshness_slot(OLD.consumer,OLD.partition_no,0);
  END IF;
  RETURN NULL;
END;
$$;

-- A checkpoint roster may span several consumers of the same home. Their
-- groups and the shared head cover 64 homes each. A row trigger that folds
-- the head between consumers can reverse the order in a neighbouring home.
-- Only this statement's transitions participate, including moves and rewinds.
CREATE FUNCTION search.group_freshness_checkpoint_updates() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE slot record;
        folded jsonb;
BEGIN
  FOR slot IN
    WITH changed AS MATERIALIZED (
      SELECT consumer, partition_no, b.position AS prior, a.position AS next
      FROM checkpoints_before b FULL JOIN checkpoints_after a USING (consumer,partition_no)
      WHERE starts_with(consumer,'search_') AND b.position IS DISTINCT FROM a.position
    ), slots AS (
      SELECT consumer,partition_no,coalesce(next,0) AS value
      FROM changed WHERE next>0 OR prior>0
      UNION ALL
      SELECT '',partition_no,0 FROM changed WHERE next IS NOT NULL GROUP BY partition_no
    )
    SELECT * FROM slots ORDER BY consumer='', consumer COLLATE "C", partition_no
  LOOP
    IF slot.consumer='' THEN
      UPDATE search.freshness_positions SET pending=false
        WHERE consumer='' AND shard=slot.partition_no AND pending RETURNING positions INTO folded;
      IF FOUND THEN
        PERFORM search.write_freshness_slot('',slot.partition_no,coalesce((folded->>slot.partition_no::text)::bigint,0));
        IF folded='{}'::jsonb THEN
          DELETE FROM search.freshness_positions WHERE consumer='' AND shard=slot.partition_no;
        END IF;
      END IF;
    ELSE
      IF slot.value>0 THEN
        INSERT INTO search.freshness_positions(consumer,shard,positions)
          VALUES (slot.consumer,slot.partition_no,jsonb_build_object(slot.partition_no,slot.value))
          ON CONFLICT (consumer,shard) DO UPDATE SET positions=EXCLUDED.positions;
      ELSE
        DELETE FROM search.freshness_positions WHERE consumer=slot.consumer AND shard=slot.partition_no;
      END IF;
      PERFORM search.write_freshness_slot(slot.consumer,slot.partition_no,slot.value);
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE TRIGGER freshness_position AFTER INSERT OR DELETE ON core.consumer_checkpoint
  FOR EACH ROW EXECUTE FUNCTION search.group_freshness_checkpoint();
CREATE TRIGGER freshness_roster AFTER UPDATE ON core.consumer_checkpoint
  REFERENCING OLD TABLE AS checkpoints_before NEW TABLE AS checkpoints_after
  FOR EACH STATEMENT EXECUTE FUNCTION search.group_freshness_checkpoint_updates();
ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_position;
ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_roster;

-- migrate:down
LOCK TABLE core.consumer_checkpoint IN SHARE ROW EXCLUSIVE MODE;
DROP TRIGGER freshness_roster ON core.consumer_checkpoint;
DROP TRIGGER freshness_position ON core.consumer_checkpoint;
DROP FUNCTION search.group_freshness_checkpoint_updates();
CREATE OR REPLACE FUNCTION search.group_freshness_checkpoint() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE folded jsonb;
BEGIN
  IF TG_OP='UPDATE' AND (OLD.consumer,OLD.partition_no,OLD.position)=(NEW.consumer,NEW.partition_no,NEW.position) THEN RETURN NULL; END IF;
  IF TG_OP<>'INSERT' AND OLD.position>0 AND starts_with(OLD.consumer,'search_')
     AND (TG_OP='DELETE' OR NEW.position=0 OR (OLD.consumer,OLD.partition_no)<>(NEW.consumer,NEW.partition_no)) THEN
    DELETE FROM search.freshness_positions WHERE consumer=OLD.consumer AND shard=OLD.partition_no;
    PERFORM search.write_freshness_slot(OLD.consumer,OLD.partition_no,0);
  END IF;
  IF TG_OP<>'DELETE' AND starts_with(NEW.consumer,'search_') THEN
    IF NEW.position>0 THEN
      INSERT INTO search.freshness_positions(consumer,shard,positions)
        VALUES (NEW.consumer,NEW.partition_no,jsonb_build_object(NEW.partition_no,NEW.position))
        ON CONFLICT (consumer,shard) DO UPDATE SET positions=EXCLUDED.positions;
      PERFORM search.write_freshness_slot(NEW.consumer,NEW.partition_no,NEW.position);
    END IF;
    -- A first replay batch can insert a zero checkpoint and advance it in this same
    -- transaction. Taking the head group on insert would invert the subsequent
    -- consumer-group then head-group order. The pending point already serves all readers.
    IF TG_OP = 'INSERT' THEN RETURN NULL; END IF;
    UPDATE search.freshness_positions SET pending=false WHERE consumer='' AND shard=NEW.partition_no AND pending
      RETURNING positions INTO folded;
    IF FOUND THEN
      PERFORM search.write_freshness_slot('',NEW.partition_no,coalesce((folded->>NEW.partition_no::text)::bigint,0));
      IF folded='{}'::jsonb THEN DELETE FROM search.freshness_positions WHERE consumer='' AND shard=NEW.partition_no; END IF;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER freshness_position AFTER INSERT OR DELETE OR UPDATE OF consumer,partition_no,position
  ON core.consumer_checkpoint FOR EACH ROW EXECUTE FUNCTION search.group_freshness_checkpoint();
ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_position;
