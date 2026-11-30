-- migrate:up
-- A generation registers one checkpoint per home in one statement. Publish its exact points
-- and merge each 64-home group once while the native checkpoint rows still protect their keys.
CREATE FUNCTION search.insert_freshness_checkpoints() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  WITH points AS (
    INSERT INTO search.freshness_positions AS p (consumer,shard,positions)
      SELECT consumer,partition_no,jsonb_build_object(partition_no,position)
      FROM inserted_checkpoints WHERE position>0 AND starts_with(consumer,'search_')
      ORDER BY consumer,partition_no
    ON CONFLICT (consumer,shard) DO UPDATE SET positions=EXCLUDED.positions
    RETURNING consumer,shard,positions
  )
  INSERT INTO search.freshness_groups AS g (consumer,shard,positions)
    SELECT consumer,shard / 64,jsonb_object_agg(shard::text,positions->shard::text)
    FROM points GROUP BY consumer,shard / 64 ORDER BY consumer,shard / 64
    ON CONFLICT (consumer,shard) DO UPDATE SET positions=g.positions || EXCLUDED.positions;
  RETURN NULL;
END;
$$;
DROP TRIGGER freshness_position ON core.consumer_checkpoint;
CREATE TRIGGER freshness_position AFTER DELETE OR UPDATE OF consumer,partition_no,position
  ON core.consumer_checkpoint FOR EACH ROW EXECUTE FUNCTION search.group_freshness_checkpoint();
CREATE TRIGGER freshness_insert AFTER INSERT ON core.consumer_checkpoint
  REFERENCING NEW TABLE AS inserted_checkpoints FOR EACH STATEMENT EXECUTE FUNCTION search.insert_freshness_checkpoints();
ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_position;
ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_insert;

-- migrate:down
DROP TRIGGER freshness_insert ON core.consumer_checkpoint;
DROP TRIGGER freshness_position ON core.consumer_checkpoint;
CREATE TRIGGER freshness_position AFTER INSERT OR DELETE OR UPDATE OF consumer,partition_no,position
  ON core.consumer_checkpoint FOR EACH ROW EXECUTE FUNCTION search.group_freshness_checkpoint();
ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_position;
DROP FUNCTION search.insert_freshness_checkpoints();
