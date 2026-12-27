-- migrate:up
-- Realm-home identities only. Related pairs are ordered, duplicates point to the canonical Thread.
CREATE TABLE content.discussion_link (
    route integer NOT NULL,
    realm_id uuid NOT NULL,
    source_id uuid NOT NULL,
    target_id uuid NOT NULL,
    duplicate boolean NOT NULL,
    link_id uuid NOT NULL,
    PRIMARY KEY (route, realm_id, source_id, target_id),
    CHECK (route = get_byte(uuid_send(realm_id), 10) * 256 + get_byte(uuid_send(realm_id), 11)),
    CHECK (route = get_byte(uuid_send(link_id), 10) * 256 + get_byte(uuid_send(link_id), 11)),
    CHECK (source_id <> target_id AND (duplicate OR source_id < target_id))
);
CREATE UNIQUE INDEX discussion_link_pair ON content.discussion_link
    (route, realm_id, (LEAST(source_id, target_id)), (GREATEST(source_id, target_id)));
CREATE UNIQUE INDEX discussion_link_canonical ON content.discussion_link
    (route, realm_id, source_id) WHERE duplicate;
CREATE INDEX discussion_link_reverse ON content.discussion_link
    (route, realm_id, target_id, source_id);
CREATE INDEX discussion_link_duplicates ON content.discussion_link
    (route, realm_id, target_id) WHERE duplicate;

-- migrate:down
DROP TABLE content.discussion_link;
