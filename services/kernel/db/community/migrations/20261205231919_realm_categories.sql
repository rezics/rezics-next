-- migrate:up

CREATE TABLE community.realm_category (
  route integer NOT NULL,
  category_id uuid NOT NULL,
  realm_id uuid NOT NULL,
  category_key text NOT NULL CHECK (category_key IN ('characters', 'works', 'concepts')),
  PRIMARY KEY (route, category_id),
  UNIQUE (route, realm_id, category_key),
  FOREIGN KEY (route, realm_id) REFERENCES community.realm (route, realm_id),
  CHECK (route = get_byte(uuid_send(category_id), 10) * 256 + get_byte(uuid_send(category_id), 11))
);

-- migrate:down
-- Categories have durable follow identities.
