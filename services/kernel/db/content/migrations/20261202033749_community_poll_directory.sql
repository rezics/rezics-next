-- migrate:up
ALTER TABLE content.community_poll
  ADD COLUMN realm_id uuid,
  ADD COLUMN directory_published boolean NOT NULL DEFAULT false,
  ADD COLUMN directory_ends_at timestamptz GENERATED ALWAYS AS
    (COALESCE(LEAST(closed_at, closes_at), 'infinity'::timestamptz)) STORED;

UPDATE content.community_poll p
SET realm_id = b.realm_id,
    directory_published = t.visibility = 'published' AND t.availability = 'available'
      AND opening.visibility = 'published' AND opening.availability = 'available' AND NOT opening.author_erased
FROM content.thread t
JOIN content.post opening ON (opening.route, opening.thread_id, opening.post_id) =
  (t.route, t.thread_id, t.first_post_id)
JOIN content.board b ON (b.route, b.board_id) =
  (get_byte(uuid_send(t.board_id), 10) * 256 + get_byte(uuid_send(t.board_id), 11), t.board_id)
WHERE (p.route, p.thread_id) = (t.route, t.thread_id) AND b.realm_id IS NOT NULL AND p.question IS NOT NULL;

CREATE INDEX community_poll_public_directory ON content.community_poll
  (realm_id, directory_ends_at DESC, thread_id DESC)
  WHERE realm_id IS NOT NULL AND directory_published AND question IS NOT NULL;

CREATE FUNCTION content.refresh_community_poll_directory() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- A Thread and its opening are co-routed. Board publication remains a read-time parent check.
  UPDATE content.community_poll p
  SET directory_published = t.visibility = 'published' AND t.availability = 'available'
    AND opening.visibility = 'published' AND opening.availability = 'available' AND NOT opening.author_erased
  FROM content.thread t
  JOIN content.post opening ON (opening.route, opening.thread_id, opening.post_id) =
    (t.route, t.thread_id, t.first_post_id)
  WHERE (p.route, p.thread_id) = (NEW.route, NEW.thread_id)
    AND (p.route, p.thread_id) = (t.route, t.thread_id)
    AND p.realm_id IS NOT NULL AND p.question IS NOT NULL
    AND p.directory_published IS DISTINCT FROM
      (t.visibility = 'published' AND t.availability = 'available' AND opening.visibility = 'published'
        AND opening.availability = 'available' AND NOT opening.author_erased);
  RETURN NEW;
END;
$$;

CREATE TRIGGER thread_refresh_community_poll_directory
AFTER UPDATE OF visibility, availability ON content.thread
FOR EACH ROW WHEN (NEW.kind = 'discussion' AND
  (NEW.visibility IS DISTINCT FROM OLD.visibility OR NEW.availability IS DISTINCT FROM OLD.availability))
EXECUTE FUNCTION content.refresh_community_poll_directory();

CREATE TRIGGER post_refresh_community_poll_directory
AFTER UPDATE OF visibility, availability, author_erased ON content.post
FOR EACH ROW WHEN (NEW.reply_to_post_id IS NULL AND
  (NEW.visibility IS DISTINCT FROM OLD.visibility OR NEW.availability IS DISTINCT FROM OLD.availability
    OR NEW.author_erased IS DISTINCT FROM OLD.author_erased))
EXECUTE FUNCTION content.refresh_community_poll_directory();

-- migrate:down
DROP TRIGGER post_refresh_community_poll_directory ON content.post;
DROP TRIGGER thread_refresh_community_poll_directory ON content.thread;
DROP FUNCTION content.refresh_community_poll_directory();
DROP INDEX content.community_poll_public_directory;
ALTER TABLE content.community_poll DROP COLUMN directory_ends_at, DROP COLUMN directory_published, DROP COLUMN realm_id;
