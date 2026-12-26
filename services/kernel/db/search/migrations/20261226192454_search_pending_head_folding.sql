-- migrate:up
-- Acquire every raising home in one deterministic order before any group,
-- including generic consumers in mixed relay pages. Insertion still leaves
-- its current head pending for the first Search advance.
DROP TRIGGER freshness_ceiling ON core.consumer_checkpoint;
CREATE TRIGGER freshness_ceiling AFTER INSERT ON core.consumer_checkpoint
    FOR EACH ROW EXECUTE FUNCTION search.maintain_freshness_home();
ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_ceiling;

CREATE OR REPLACE FUNCTION search.group_freshness_checkpoint_updates() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE slot record;
        folded jsonb;
BEGIN
  FOR slot IN
    WITH changed AS MATERIALIZED (
      SELECT consumer, partition_no, b.position AS prior, a.position AS next
      FROM checkpoints_before b FULL JOIN checkpoints_after a USING (consumer,partition_no)
      WHERE b.position IS DISTINCT FROM a.position
    ), slots AS (
      SELECT 0 AS phase, '' AS consumer,partition_no,max(next) AS value
      FROM changed WHERE next>0 GROUP BY partition_no
      UNION ALL
      SELECT 1,consumer,partition_no,coalesce(next,0)
      FROM changed WHERE starts_with(consumer,'search_') AND (next>0 OR prior>0)
      UNION ALL
      SELECT 2,'',partition_no,0 FROM changed
      WHERE starts_with(consumer,'search_') AND next IS NOT NULL GROUP BY partition_no
    )
    SELECT * FROM slots ORDER BY phase, consumer COLLATE "C", partition_no
  LOOP
    IF slot.phase=0 THEN
      INSERT INTO search.freshness_home AS h(partition_no, checkpoint_ceiling)
      SELECT slot.partition_no,slot.value WHERE NOT EXISTS (
        SELECT FROM search.freshness_home prior
        WHERE prior.partition_no=slot.partition_no AND prior.checkpoint_ceiling>=slot.value
      )
      ON CONFLICT (partition_no) DO UPDATE SET checkpoint_ceiling=EXCLUDED.checkpoint_ceiling
        WHERE h.checkpoint_ceiling<EXCLUDED.checkpoint_ceiling;
    ELSIF slot.phase=2 THEN
      -- A concurrent ceiling writer may own this individual head before
      -- requesting the group we already hold for a neighbouring home. The
      -- pending value still overrides its folded slot in every reader.
      WITH ready AS MATERIALIZED (
        SELECT consumer,shard FROM search.freshness_positions
        WHERE consumer='' AND shard=slot.partition_no AND pending
        FOR NO KEY UPDATE SKIP LOCKED
      )
      UPDATE search.freshness_positions p SET pending=false
        FROM ready r WHERE (p.consumer,p.shard)=(r.consumer,r.shard)
        RETURNING p.positions INTO folded;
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

-- migrate:down
DROP TRIGGER freshness_ceiling ON core.consumer_checkpoint;
CREATE TRIGGER freshness_ceiling AFTER INSERT OR UPDATE OF partition_no, "position" ON core.consumer_checkpoint
    FOR EACH ROW EXECUTE FUNCTION search.maintain_freshness_home();
ALTER TABLE core.consumer_checkpoint ENABLE ALWAYS TRIGGER freshness_ceiling;

CREATE OR REPLACE FUNCTION search.group_freshness_checkpoint_updates() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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
