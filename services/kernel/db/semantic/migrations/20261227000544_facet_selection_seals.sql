-- migrate:up
-- A writer advances only its existing home range. The first later write to
-- any range makes the property seekable, including a previously absent range.
ALTER TABLE semantic.facet_selection_revision
  ADD COLUMN sealed_revision bigint NOT NULL DEFAULT 0 CHECK (sealed_revision BETWEEN 0 AND revision);
CREATE INDEX facet_selection_changed_range ON semantic.facet_selection_revision(property)
  WHERE sealed_revision<>revision;

CREATE TABLE semantic.facet_selection_seal (
  partition_no integer NOT NULL CHECK (partition_no=0),
  property text COLLATE "C" NOT NULL CHECK (property<>''),
  generation numeric(21,0) NOT NULL CHECK (generation>=0),
  reset_revision bigint NOT NULL CHECK (reset_revision>=0),
  PRIMARY KEY (partition_no,property)
);

-- migrate:down
DROP TABLE semantic.facet_selection_seal;
DROP INDEX semantic.facet_selection_changed_range;
ALTER TABLE semantic.facet_selection_revision DROP COLUMN sealed_revision;
