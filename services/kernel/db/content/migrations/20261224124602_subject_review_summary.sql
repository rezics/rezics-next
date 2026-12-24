-- migrate:up
-- A cleared selection keeps its identity so a stale editor cannot recreate it.
CREATE TABLE content.subject_review_summary (
    route integer NOT NULL,
    place_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    selection_id uuid NOT NULL,
    post_id uuid,
    CHECK (route = get_byte(uuid_send(place_id), 10) * 256 + get_byte(uuid_send(place_id), 11)),
    CHECK (route = get_byte(uuid_send(selection_id), 10) * 256 + get_byte(uuid_send(selection_id), 11)),
    PRIMARY KEY (route, place_id, subject_id)
);

-- migrate:down
DROP TABLE content.subject_review_summary;
