-- migrate:up
CREATE TABLE semantic.relation_receiver_coverage (
  route integer NOT NULL,
  subject_id uuid NOT NULL,
  inbound boolean NOT NULL,
  property text NOT NULL,
  publication_id uuid NOT NULL,
  generation integer NOT NULL CHECK (generation > 0),
  pending boolean NOT NULL,
  CHECK (route = get_byte(uuid_send(subject_id), 10) * 256 + get_byte(uuid_send(subject_id), 11)),
  CHECK (property <> ''),
  PRIMARY KEY (route, subject_id, inbound, property, publication_id)
);

CREATE INDEX relation_receiver_pending
  ON semantic.relation_receiver_coverage (route, subject_id, inbound, property)
  WHERE pending;

-- migrate:down
DROP TABLE semantic.relation_receiver_coverage;
