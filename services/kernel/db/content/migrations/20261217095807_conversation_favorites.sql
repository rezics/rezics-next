-- migrate:up
ALTER TABLE content.favorite DROP CONSTRAINT favorite_target_kind_check,
  ADD CONSTRAINT favorite_target_kind_check CHECK (target_kind = 'thread' OR
    (post_id IS NULL AND target_kind IN ('subject', 'realm', 'zone', 'collection', 'conversation')));

-- migrate:down
ALTER TABLE content.favorite DROP CONSTRAINT favorite_target_kind_check,
  ADD CONSTRAINT favorite_target_kind_check CHECK (target_kind = 'thread' OR
    (post_id IS NULL AND target_kind IN ('subject', 'realm', 'zone', 'collection')));
