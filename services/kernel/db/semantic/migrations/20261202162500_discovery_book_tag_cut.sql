-- migrate:up
CREATE TABLE semantic.discovery_book_tag_revision (
  lane integer PRIMARY KEY CHECK (lane BETWEEN 0 AND 7),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  changes uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(changes) <= 8)
);

INSERT INTO semantic.discovery_book_tag_revision(lane) SELECT generate_series(0,7);

-- The eight lanes separate unrelated writers. Each row keeps its newest changes first.
CREATE FUNCTION semantic.record_discovery_book_tag_change(ids uuid[]) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE changed record;
BEGIN
  FOR changed IN
    SELECT DISTINCT get_byte(uuid_send(id),11) / 16 % 8 AS lane,id
    FROM unnest(ids) AS input(id) WHERE id IS NOT NULL ORDER BY lane,id
  LOOP
    UPDATE semantic.discovery_book_tag_revision r
    SET revision=r.revision+1,changes=array_prepend(changed.id,r.changes[1:7])
    WHERE r.lane=changed.lane;
    IF NOT FOUND THEN RAISE EXCEPTION 'Book tag revision lane is missing'; END IF;
  END LOOP;
END
$$;

CREATE FUNCTION semantic.capture_discovery_book_tag_change() RETURNS trigger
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

-- No ordinary Book birth or edit changes the authority for an already validated tag.
CREATE TRIGGER discovery_book_tag_delete AFTER DELETE ON semantic.subject FOR EACH ROW
  WHEN (OLD.type='skos:Concept' AND OLD.visibility='visible')
  EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();
CREATE TRIGGER discovery_book_tag_update AFTER UPDATE OF route,subject_id,type,visibility ON semantic.subject FOR EACH ROW
  WHEN (OLD.type='skos:Concept' AND OLD.visibility='visible' AND
    (OLD.route,OLD.subject_id,OLD.type,OLD.visibility) IS DISTINCT FROM
    (NEW.route,NEW.subject_id,NEW.type,NEW.visibility))
  EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();
CREATE TRIGGER discovery_book_tag_truncate AFTER TRUNCATE ON semantic.subject FOR EACH STATEMENT
  EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();
CREATE TRIGGER discovery_book_tag_redirect AFTER INSERT OR DELETE OR UPDATE OF route,subject_id,sequence,target
  ON semantic.redirect FOR EACH ROW EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();
CREATE TRIGGER discovery_book_tag_redirect_truncate AFTER TRUNCATE ON semantic.redirect FOR EACH STATEMENT
  EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();
-- search_agent_erased reads the presence of this exact deterministic v8 identity.
CREATE TRIGGER discovery_book_tag_erasure AFTER INSERT OR UPDATE OF route,account_id ON access.erasure FOR EACH ROW
  EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();

CREATE FUNCTION semantic.discovery_book_tag_cut_current(cut jsonb, tags jsonb) RETURNS boolean
LANGUAGE sql STABLE STRICT AS $$
WITH deltas AS MATERIALIZED (
  SELECT r.revision-(cut->'revisions'->>r.lane)::bigint AS distance,r.changes
  FROM semantic.discovery_book_tag_revision r
), bounded AS MATERIALIZED (
  SELECT d.*
  FROM deltas d
  WHERE (SELECT count(distance)=8 AND min(distance)>=0 AND sum(distance)<=8
           AND bool_and(distance<=cardinality(changes)) FROM deltas)
)
SELECT EXISTS (
  SELECT FROM core.partition_coverage p WHERE p.singleton AND p.generation::text=cut->>'placement'
)
  AND jsonb_array_length(cut->'revisions')=8 AND (SELECT count(*)=8 FROM bounded)
  AND NOT EXISTS (
    SELECT FROM bounded b CROSS JOIN LATERAL unnest(b.changes[1:b.distance::integer]) changed(id)
    WHERE tags ? changed.id::text
  )
$$;

-- migrate:down
DROP FUNCTION semantic.discovery_book_tag_cut_current(jsonb,jsonb);
DROP TRIGGER discovery_book_tag_erasure ON access.erasure;
DROP TRIGGER discovery_book_tag_redirect_truncate ON semantic.redirect;
DROP TRIGGER discovery_book_tag_redirect ON semantic.redirect;
DROP TRIGGER discovery_book_tag_truncate ON semantic.subject;
DROP TRIGGER discovery_book_tag_update ON semantic.subject;
DROP TRIGGER discovery_book_tag_delete ON semantic.subject;
DROP FUNCTION semantic.capture_discovery_book_tag_change();
DROP FUNCTION semantic.record_discovery_book_tag_change(uuid[]);
DROP TABLE semantic.discovery_book_tag_revision;
