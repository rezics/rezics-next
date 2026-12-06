-- migrate:up
DROP TRIGGER realm_revision_board_scheme ON community.realm_revision;
DROP FUNCTION community.inherit_realm_board_scheme();
ALTER TABLE community.realm DROP COLUMN board_scheme_id;
ALTER TABLE community.realm_revision DROP COLUMN board_scheme_id;

-- migrate:down
-- Realm classification uses Subjects.
