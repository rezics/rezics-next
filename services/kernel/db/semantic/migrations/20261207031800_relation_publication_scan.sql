-- migrate:up
CREATE TABLE semantic.relation_publication_scan (
  partition_no integer NOT NULL,
  origin_epoch integer NOT NULL,
  origin_position bigint NOT NULL,
  generation integer NOT NULL CHECK (generation > 0),
  through_position bigint NOT NULL CHECK (through_position >= origin_position),
  barrier boolean NOT NULL DEFAULT false,
  identity_basis jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(identity_basis) = 'object'),
  PRIMARY KEY (partition_no, origin_epoch, origin_position),
  FOREIGN KEY (partition_no, origin_epoch, origin_position)
    REFERENCES semantic.relation_publication (partition_no, origin_epoch, origin_position) ON DELETE CASCADE
);

CREATE TABLE semantic.relation_publication_scan_subject (
  partition_no integer NOT NULL,
  origin_epoch integer NOT NULL,
  origin_position bigint NOT NULL,
  subject_id uuid NOT NULL,
  PRIMARY KEY (partition_no, origin_epoch, origin_position, subject_id),
  FOREIGN KEY (partition_no, origin_epoch, origin_position)
    REFERENCES semantic.relation_publication_scan (partition_no, origin_epoch, origin_position) ON DELETE CASCADE
);

-- migrate:down
DROP TABLE semantic.relation_publication_scan_subject;
DROP TABLE semantic.relation_publication_scan;
