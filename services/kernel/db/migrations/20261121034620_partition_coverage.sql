-- migrate:up
LOCK TABLE core.partition IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE core.partition_coverage (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  generation uuid NOT NULL DEFAULT gen_random_uuid(),
  ready boolean NOT NULL DEFAULT false
);
INSERT INTO core.partition_coverage DEFAULT VALUES;

-- Node text can be wider than a B-tree key. A digest collision conservatively
-- withholds that bucket until its references have all drained.
CREATE TABLE core.partition_coverage_node (
  node_key bytea PRIMARY KEY,
  node text COLLATE "C",
  active_count integer NOT NULL CHECK (active_count BETWEEN 0 AND 4096)
);
INSERT INTO core.partition_coverage_node(node_key,node,active_count)
SELECT sha256(convert_to(p.node,'UTF8')),
  CASE WHEN count(DISTINCT p.node COLLATE "C")=1 THEN min(p.node COLLATE "C") END,
  count(*)::integer
FROM core.partition p
WHERE p.partition_no BETWEEN 0 AND 4095 AND p.write_state='active' AND p.moved_to IS NULL
GROUP BY sha256(convert_to(p.node,'UTF8'));

CREATE FUNCTION core.refresh_partition_coverage() RETURNS void LANGUAGE sql AS $$
  UPDATE core.partition_coverage SET generation=gen_random_uuid(),ready=EXISTS (
    SELECT 1 FROM core.partition p JOIN core.partition_coverage_node n
      ON n.node_key=sha256(convert_to(p.node,'UTF8')) AND n.node=p.node COLLATE "C"
    WHERE p.partition_no=0 AND p.write_state='active' AND p.moved_to IS NULL AND n.active_count=4096
  ) WHERE singleton;
$$;
SELECT core.refresh_partition_coverage();

CREATE FUNCTION core.capture_partition_coverage() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE was_active boolean := false; is_active boolean := false; affected_node bytea;
BEGIN
  IF TG_OP='UPDATE' AND ROW(OLD.partition_no,OLD.node COLLATE "C",OLD.write_state,OLD.moved_to,OLD.epoch)
    IS NOT DISTINCT FROM ROW(NEW.partition_no,NEW.node COLLATE "C",NEW.write_state,NEW.moved_to,NEW.epoch)
  THEN RETURN NULL; END IF;
  IF TG_OP<>'INSERT' THEN
    was_active := OLD.partition_no BETWEEN 0 AND 4095 AND OLD.write_state='active' AND OLD.moved_to IS NULL;
  END IF;
  IF TG_OP<>'DELETE' THEN
    is_active := NEW.partition_no BETWEEN 0 AND 4095 AND NEW.write_state='active' AND NEW.moved_to IS NULL;
  END IF;

  PERFORM 1 FROM core.partition_coverage WHERE singleton FOR UPDATE;
  IF was_active AND (NOT is_active OR OLD.node COLLATE "C" IS DISTINCT FROM NEW.node COLLATE "C") THEN
    affected_node := sha256(convert_to(OLD.node,'UTF8'));
    UPDATE core.partition_coverage_node n SET active_count=n.active_count-1 WHERE n.node_key=affected_node;
    DELETE FROM core.partition_coverage_node n WHERE n.node_key=affected_node AND n.active_count=0;
  END IF;
  IF is_active AND (NOT was_active OR OLD.node COLLATE "C" IS DISTINCT FROM NEW.node COLLATE "C") THEN
    INSERT INTO core.partition_coverage_node AS n(node_key,node,active_count)
    VALUES (sha256(convert_to(NEW.node,'UTF8')),NEW.node,1)
    ON CONFLICT (node_key) DO UPDATE SET active_count=n.active_count+1,
      node=CASE WHEN n.node=EXCLUDED.node THEN n.node END;
  END IF;
  PERFORM core.refresh_partition_coverage();
  RETURN NULL;
END; $$;
CREATE TRIGGER partition_coverage_change AFTER INSERT OR UPDATE OF partition_no,node,write_state,moved_to,epoch
OR DELETE ON core.partition FOR EACH ROW EXECUTE FUNCTION core.capture_partition_coverage();

CREATE FUNCTION core.clear_partition_coverage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM core.partition_coverage_node;
  UPDATE core.partition_coverage SET generation=gen_random_uuid(),ready=false WHERE singleton;
  RETURN NULL;
END; $$;
CREATE TRIGGER partition_coverage_truncate AFTER TRUNCATE ON core.partition
FOR EACH STATEMENT EXECUTE FUNCTION core.clear_partition_coverage();

-- migrate:down
DROP TRIGGER partition_coverage_truncate ON core.partition;
DROP TRIGGER partition_coverage_change ON core.partition;
DROP FUNCTION core.clear_partition_coverage();
DROP FUNCTION core.capture_partition_coverage();
DROP FUNCTION core.refresh_partition_coverage();
DROP TABLE core.partition_coverage_node,core.partition_coverage;
