-- migrate:up

ALTER TABLE content.thread
  ADD COLUMN publication_place_id uuid,
  ADD COLUMN publication_audience_id uuid;

UPDATE content.thread t
SET publication_place_id = COALESCE(
      (SELECT b.realm_id FROM content.board b
       WHERE b.route = get_byte(uuid_send(t.board_id), 10) * 256 + get_byte(uuid_send(t.board_id), 11)
         AND b.board_id = t.board_id),
      '00000000-0000-8000-8000-000000000000'::uuid
    ),
    publication_audience_id = t.board_id;

ALTER TABLE content.thread
  ALTER COLUMN publication_place_id SET NOT NULL;

DROP TRIGGER thread_identity ON content.thread;
CREATE TRIGGER thread_identity BEFORE UPDATE ON content.thread
FOR EACH ROW EXECUTE FUNCTION content.guard_identity(
  'route', 'thread_id', 'author_account_id', 'board_id', 'first_post_id', 'kind', 'review_subject_id', 'created_at',
  'discussion_subject_id', 'publication_place_id', 'publication_audience_id'
);

-- migrate:down
-- Publication place and inherited audience belong to the immutable thread identity.
