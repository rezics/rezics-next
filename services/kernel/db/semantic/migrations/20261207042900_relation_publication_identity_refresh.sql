-- migrate:up
-- Reclassify tentative scans created before their receiving addresses were retained.
DELETE FROM semantic.relation_publication_scan;

ALTER TABLE semantic.relation_publication_scan ADD COLUMN identity_refresh jsonb;
ALTER TABLE semantic.relation_publication_scan_subject
  ADD COLUMN blocks boolean NOT NULL DEFAULT true,
  ADD COLUMN redirect_sequence integer NOT NULL DEFAULT 0,
  ADD COLUMN subject_home integer GENERATED ALWAYS AS
    ((get_byte(uuid_send(subject_id), 10) * 256 + get_byte(uuid_send(subject_id), 11)) / 16) STORED;
CREATE INDEX relation_publication_scan_subject_home_idx ON semantic.relation_publication_scan_subject
  (partition_no, origin_epoch, origin_position, subject_home, subject_id);

-- migrate:down
DELETE FROM semantic.relation_publication_scan;
DROP INDEX semantic.relation_publication_scan_subject_home_idx;
ALTER TABLE semantic.relation_publication_scan_subject
  DROP COLUMN subject_home, DROP COLUMN redirect_sequence, DROP COLUMN blocks;
ALTER TABLE semantic.relation_publication_scan DROP COLUMN identity_refresh;
