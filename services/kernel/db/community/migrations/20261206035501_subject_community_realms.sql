-- migrate:up
CREATE TABLE community.subject_community_realms (
  route integer NOT NULL,
  subject_id uuid NOT NULL,
  revision_id uuid NOT NULL,
  source_realm_ids uuid[] NOT NULL,
  official_realm_id uuid,
  PRIMARY KEY (route, subject_id),
  CHECK (route = get_byte(uuid_send(subject_id), 10) * 256 + get_byte(uuid_send(subject_id), 11)),
  CHECK (route = get_byte(uuid_send(revision_id), 10) * 256 + get_byte(uuid_send(revision_id), 11)),
  CHECK (cardinality(source_realm_ids) <= 4 AND array_position(source_realm_ids, NULL) IS NULL)
);

-- migrate:down
DROP TABLE community.subject_community_realms;
