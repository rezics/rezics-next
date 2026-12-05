-- migrate:up

ALTER TABLE content.board ALTER COLUMN subject_id DROP NOT NULL;

ALTER TABLE content.board ADD CONSTRAINT board_realm_default_scope
  CHECK (subject_id IS NOT NULL OR (realm_id IS NOT NULL AND purpose = 'discussion'));

CREATE UNIQUE INDEX board_realm_default_discussion_idx ON content.board (route, realm_id)
  WHERE subject_id IS NULL;

DROP INDEX content.board_realm_page;
CREATE INDEX board_realm_page ON content.board (route, realm_id, board_id DESC)
  WHERE realm_id IS NOT NULL AND subject_id IS NOT NULL;

-- migrate:down
-- Realm discussion destinations have no catalogue Subject.
