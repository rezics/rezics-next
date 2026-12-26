-- migrate:up
-- The editor can be erased independently of the Book. Keep one locator
-- per Book even if the editor later loses the role or changes teams.
CREATE TABLE content.manuscript_title_locator (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    editor_id uuid NOT NULL,
    catalogue_id uuid NOT NULL,
    PRIMARY KEY (route, editor_id, catalogue_id),
    CHECK (route = get_byte(uuid_send(editor_id), 10) * 256 + get_byte(uuid_send(editor_id), 11))
);
CREATE INDEX manuscript_title_locator_book ON content.manuscript_title_locator (catalogue_id, route, editor_id);

-- The Book remembers only visited partitions. A cancelled reservation
-- leaves no editor identity here. Book erasure needs no all-home scan.
CREATE TABLE content.manuscript_title_locator_home (
    route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
    catalogue_id uuid NOT NULL,
    editor_partition integer NOT NULL CHECK (editor_partition BETWEEN 0 AND 4095),
    PRIMARY KEY (route, catalogue_id, editor_partition),
    CHECK (route = get_byte(uuid_send(catalogue_id), 10) * 256 + get_byte(uuid_send(catalogue_id), 11))
);

-- migrate:down
DROP TABLE content.manuscript_title_locator_home;
DROP TABLE content.manuscript_title_locator;
