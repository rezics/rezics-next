-- migrate:up
-- Subject creation installs its selection head in an AFTER trigger. Erasure
-- removes both rows in the same transaction. An absent head cannot mean empty.
ALTER TABLE semantic.subject ADD CONSTRAINT subject_selection_head
  FOREIGN KEY (route,subject_id) REFERENCES semantic.search_selection_state(route,subject_id)
  DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX search_selection_pending ON semantic.search_selection_state(route,subject_id) WHERE NOT ready;
CREATE INDEX search_selected_contributor ON semantic.search_selected(property,route,subject_id) WHERE active;

-- One counter per property and 64-home range, keyed by its first home.
-- A sequence could advance before a writer commits and hide a later change.
CREATE TABLE semantic.facet_selection_revision (
  partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095 AND partition_no%64=0),
  property text COLLATE "C" NOT NULL,
  revision bigint NOT NULL CHECK (revision>0),
  PRIMARY KEY (partition_no,property)
);

CREATE FUNCTION semantic.change_facet_selection() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='TRUNCATE' THEN
    -- The empty property is reserved for a whole-store reset.
    INSERT INTO semantic.facet_selection_revision AS r VALUES (0,'',1)
    ON CONFLICT (partition_no,property) DO UPDATE SET revision=r.revision+1;
    RETURN NULL;
  END IF;
  INSERT INTO semantic.facet_selection_revision AS r(partition_no,property,revision)
  SELECT home,property,1 FROM (
    SELECT (OLD.route/1024)*64 AS home, OLD.property AS property WHERE TG_OP<>'INSERT' AND OLD.active
    UNION
    SELECT (NEW.route/1024)*64, NEW.property WHERE TG_OP<>'DELETE' AND NEW.active
  ) touched ORDER BY home,property
  ON CONFLICT (partition_no,property) DO UPDATE SET revision=r.revision+1;
  RETURN NULL;
END;
$$;
CREATE TRIGGER facet_selection_changed AFTER INSERT OR DELETE OR UPDATE ON semantic.search_selected
  FOR EACH ROW EXECUTE FUNCTION semantic.change_facet_selection();
CREATE TRIGGER facet_selection_reset AFTER TRUNCATE ON semantic.search_selected
  FOR EACH STATEMENT EXECUTE FUNCTION semantic.change_facet_selection();

-- migrate:down
DROP TRIGGER facet_selection_reset ON semantic.search_selected;
DROP TRIGGER facet_selection_changed ON semantic.search_selected;
DROP FUNCTION semantic.change_facet_selection();
DROP TABLE semantic.facet_selection_revision;
DROP INDEX semantic.search_selected_contributor;
DROP INDEX semantic.search_selection_pending;
ALTER TABLE semantic.subject DROP CONSTRAINT subject_selection_head;
