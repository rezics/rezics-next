-- migrate:up
-- Reconcile any earlier replay before trusting ready placement for the new read.
LOCK TABLE core.partition IN SHARE ROW EXCLUSIVE MODE;
DELETE FROM core.partition_coverage_node;
INSERT INTO core.partition_coverage_node(node_key,node,active_count)
SELECT sha256(convert_to(p.node,'UTF8')),
  CASE WHEN count(DISTINCT p.node COLLATE "C")=1 THEN min(p.node COLLATE "C") END,
  count(*)::integer
FROM core.partition p
WHERE p.partition_no BETWEEN 0 AND 4095 AND p.write_state='active' AND p.moved_to IS NULL
GROUP BY sha256(convert_to(p.node,'UTF8'));
SELECT core.refresh_partition_coverage();
ALTER TABLE core.partition ENABLE ALWAYS TRIGGER partition_coverage_change;
ALTER TABLE core.partition ENABLE ALWAYS TRIGGER partition_coverage_truncate;

-- The backfill and the writer hooks become visible in the same transaction.
LOCK TABLE semantic.subject, semantic.redirect, access.erasure IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE semantic.discovery_book_direct_tag (subject_id uuid PRIMARY KEY);

CREATE FUNCTION semantic.rebuild_discovery_book_direct_tags() RETURNS void
LANGUAGE sql AS $$
  DELETE FROM semantic.discovery_book_direct_tag;
  INSERT INTO semantic.discovery_book_direct_tag
  SELECT s.subject_id FROM semantic.search_subject s
  LEFT JOIN LATERAL (
    SELECT r.target FROM semantic.redirect r
    WHERE (r.route,r.subject_id)=(s.route,s.subject_id)
    ORDER BY r.sequence DESC LIMIT 1
  ) redirect ON true
  WHERE s.type='skos:Concept' AND s.visibility='visible' AND redirect.target IS NULL;
$$;

SELECT semantic.rebuild_discovery_book_direct_tags();

CREATE FUNCTION semantic.refresh_discovery_book_direct_tag(tag uuid) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE route_no integer := get_byte(uuid_send(tag),10)*256+get_byte(uuid_send(tag),11);
BEGIN
  IF EXISTS (
    SELECT 1 FROM semantic.search_subject s
    WHERE (s.route,s.subject_id)=(route_no,tag) AND s.type='skos:Concept' AND s.visibility='visible'
      AND (SELECT r.target FROM semantic.redirect r WHERE (r.route,r.subject_id)=(route_no,tag)
           ORDER BY r.sequence DESC LIMIT 1) IS NULL
  ) THEN
    INSERT INTO semantic.discovery_book_direct_tag VALUES (tag) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM semantic.discovery_book_direct_tag WHERE subject_id=tag;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION semantic.capture_discovery_book_tag_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE old_tag uuid; new_tag uuid; changed record;
BEGIN
  IF TG_OP='TRUNCATE' THEN
    UPDATE semantic.discovery_book_tag_revision SET revision=revision+9,changes='{}';
    PERFORM semantic.rebuild_discovery_book_direct_tags();
    RETURN NULL;
  END IF;
  IF TG_TABLE_NAME='subject' THEN
    IF TG_OP<>'INSERT' AND OLD.type='skos:Concept' AND OLD.visibility='visible' THEN old_tag:=OLD.subject_id; END IF;
    IF TG_OP<>'DELETE' AND NEW.type='skos:Concept' AND NEW.visibility='visible' THEN new_tag:=NEW.subject_id; END IF;
  ELSIF TG_TABLE_SCHEMA='access' THEN
    IF TG_OP<>'INSERT' THEN old_tag:=semantic.personal_agent_id(OLD.account_id); END IF;
    IF TG_OP<>'DELETE' THEN new_tag:=semantic.personal_agent_id(NEW.account_id); END IF;
  ELSE
    IF TG_OP<>'INSERT' THEN old_tag:=OLD.subject_id; END IF;
    IF TG_OP<>'DELETE' THEN new_tag:=NEW.subject_id; END IF;
  END IF;
  FOR changed IN
    SELECT DISTINCT id,get_byte(uuid_send(id),11)/16%8 AS lane,
      (TG_TABLE_NAME<>'subject' OR id IS NOT DISTINCT FROM old_tag) AS invalidate
    FROM unnest(ARRAY[old_tag,new_tag]) AS input(id) WHERE id IS NOT NULL ORDER BY lane,id
  LOOP
    IF changed.invalidate THEN
      PERFORM semantic.record_discovery_book_tag_change(ARRAY[changed.id]);
    ELSE
      -- A gain still serializes with a concurrent loss of the same proof.
      UPDATE semantic.discovery_book_tag_revision SET revision=revision WHERE lane=changed.lane;
      IF NOT FOUND THEN RAISE EXCEPTION 'Book tag revision lane is missing'; END IF;
    END IF;
    -- A later statement observes the committed writer after the lane lock.
    PERFORM semantic.refresh_discovery_book_direct_tag(changed.id);
  END LOOP;
  RETURN NULL;
END
$$;

CREATE TRIGGER discovery_book_tag_insert AFTER INSERT ON semantic.subject FOR EACH ROW
  WHEN (NEW.type='skos:Concept' AND NEW.visibility='visible')
  EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();
DROP TRIGGER discovery_book_tag_update ON semantic.subject;
CREATE TRIGGER discovery_book_tag_update AFTER UPDATE OF route,subject_id,type,visibility ON semantic.subject FOR EACH ROW
  WHEN (((OLD.type='skos:Concept' AND OLD.visibility='visible') OR (NEW.type='skos:Concept' AND NEW.visibility='visible'))
    AND (OLD.route,OLD.subject_id,OLD.type,OLD.visibility) IS DISTINCT FROM
      (NEW.route,NEW.subject_id,NEW.type,NEW.visibility))
  EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();
DROP TRIGGER discovery_book_tag_erasure ON access.erasure;
CREATE TRIGGER discovery_book_tag_erasure AFTER INSERT OR DELETE OR UPDATE OF route,account_id ON access.erasure FOR EACH ROW
  EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();
CREATE TRIGGER discovery_book_tag_erasure_truncate AFTER TRUNCATE ON access.erasure FOR EACH STATEMENT
  EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();

ALTER TABLE semantic.subject ENABLE ALWAYS TRIGGER discovery_book_tag_insert;
ALTER TABLE semantic.subject ENABLE ALWAYS TRIGGER discovery_book_tag_update;
ALTER TABLE semantic.subject ENABLE ALWAYS TRIGGER discovery_book_tag_delete;
ALTER TABLE semantic.subject ENABLE ALWAYS TRIGGER discovery_book_tag_truncate;
ALTER TABLE semantic.redirect ENABLE ALWAYS TRIGGER discovery_book_tag_redirect;
ALTER TABLE semantic.redirect ENABLE ALWAYS TRIGGER discovery_book_tag_redirect_truncate;
ALTER TABLE access.erasure ENABLE ALWAYS TRIGGER discovery_book_tag_erasure;
ALTER TABLE access.erasure ENABLE ALWAYS TRIGGER discovery_book_tag_erasure_truncate;

-- migrate:down
ALTER TABLE core.partition ENABLE TRIGGER partition_coverage_change;
ALTER TABLE core.partition ENABLE TRIGGER partition_coverage_truncate;
ALTER TABLE semantic.subject ENABLE TRIGGER discovery_book_tag_delete;
ALTER TABLE semantic.subject ENABLE TRIGGER discovery_book_tag_truncate;
ALTER TABLE semantic.redirect ENABLE TRIGGER discovery_book_tag_redirect;
ALTER TABLE semantic.redirect ENABLE TRIGGER discovery_book_tag_redirect_truncate;

DROP TRIGGER discovery_book_tag_insert ON semantic.subject;
DROP TRIGGER discovery_book_tag_update ON semantic.subject;
DROP TRIGGER discovery_book_tag_erasure ON access.erasure;
DROP TRIGGER discovery_book_tag_erasure_truncate ON access.erasure;
CREATE TRIGGER discovery_book_tag_update AFTER UPDATE OF route,subject_id,type,visibility ON semantic.subject FOR EACH ROW
  WHEN (OLD.type='skos:Concept' AND OLD.visibility='visible' AND
    (OLD.route,OLD.subject_id,OLD.type,OLD.visibility) IS DISTINCT FROM
    (NEW.route,NEW.subject_id,NEW.type,NEW.visibility))
  EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();
CREATE TRIGGER discovery_book_tag_erasure AFTER INSERT OR UPDATE OF route,account_id ON access.erasure FOR EACH ROW
  EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();

CREATE OR REPLACE FUNCTION semantic.capture_discovery_book_tag_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='TRUNCATE' THEN
    -- A cut before the reset cannot prove disjointness.
    UPDATE semantic.discovery_book_tag_revision SET revision=revision+9,changes='{}';
  ELSIF TG_TABLE_SCHEMA='access' THEN
    PERFORM semantic.record_discovery_book_tag_change(ARRAY[semantic.personal_agent_id(NEW.account_id)]);
  ELSIF TG_TABLE_NAME='subject' OR TG_OP='DELETE' THEN
    PERFORM semantic.record_discovery_book_tag_change(ARRAY[OLD.subject_id]);
  ELSIF TG_OP='INSERT' THEN
    PERFORM semantic.record_discovery_book_tag_change(ARRAY[NEW.subject_id]);
  ELSE
    PERFORM semantic.record_discovery_book_tag_change(ARRAY[OLD.subject_id,NEW.subject_id]);
  END IF;
  RETURN NULL;
END
$$;

DROP FUNCTION semantic.refresh_discovery_book_direct_tag(uuid);
DROP FUNCTION semantic.rebuild_discovery_book_direct_tags();
DROP TABLE semantic.discovery_book_direct_tag;
