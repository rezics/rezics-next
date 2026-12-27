-- migrate:up
-- An existing candidate can move across a saved seek even when this reader
-- cannot see the reply. Keep one witness per source, independent of list size.
CREATE TABLE content.discussion_order_generation (
    route integer NOT NULL,
    owner_kind text NOT NULL CHECK (owner_kind IN ('board', 'subject')),
    owner_id uuid NOT NULL,
    generation uuid NOT NULL DEFAULT gen_random_uuid(),
    CHECK (route = get_byte(uuid_send(owner_id), 10) * 256 + get_byte(uuid_send(owner_id), 11)),
    PRIMARY KEY (route, owner_kind, owner_id)
);

CREATE FUNCTION content.record_discussion_order_move() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    source_id uuid;
BEGIN
    IF TG_ARGV[0] = 'board' THEN
        source_id := NEW.board_id;
    ELSE
        source_id := NEW.subject_id;
    END IF;
    INSERT INTO content.discussion_order_generation (route, owner_kind, owner_id)
    VALUES (NEW.route, TG_ARGV[0], source_id)
    ON CONFLICT (route, owner_kind, owner_id) DO UPDATE SET generation = EXCLUDED.generation;
    RETURN NULL;
END;
$$;

CREATE TRIGGER board_discussion_order_move
AFTER UPDATE OF last_activity_at ON content.publication_policy_thread
FOR EACH ROW WHEN (OLD.published_at IS NOT NULL AND NEW.last_activity_at IS DISTINCT FROM OLD.last_activity_at)
EXECUTE FUNCTION content.record_discussion_order_move('board');

CREATE TRIGGER subject_discussion_order_move
AFTER UPDATE OF last_activity_at ON content.subject_thread
FOR EACH ROW WHEN (OLD.kind = 'discussion' AND OLD.published_at IS NOT NULL
                   AND NEW.last_activity_at IS DISTINCT FROM OLD.last_activity_at)
EXECUTE FUNCTION content.record_discussion_order_move('subject');

-- migrate:down
DROP TRIGGER subject_discussion_order_move ON content.subject_thread;
DROP TRIGGER board_discussion_order_move ON content.publication_policy_thread;
DROP FUNCTION content.record_discussion_order_move();
DROP TABLE content.discussion_order_generation;
