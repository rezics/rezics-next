-- migrate:up
CREATE OR REPLACE FUNCTION content.refresh_community_poll_directory() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  opening_id uuid;
  thread_published boolean;
BEGIN
  -- Select the immutable opening key first. Joining through the thread prefix alone
  -- can scan every reply during an otherwise point-sized moderation decision.
  SELECT t.first_post_id, t.visibility = 'published' AND t.availability = 'available'
    INTO opening_id, thread_published
  FROM content.thread t
  WHERE (t.route, t.thread_id) = (NEW.route, NEW.thread_id);
  IF NOT FOUND THEN RETURN NEW; END IF;

  UPDATE content.community_poll p
  SET directory_published = thread_published AND opening.visibility = 'published'
    AND opening.availability = 'available' AND NOT opening.author_erased
  FROM content.post opening
  WHERE (p.route, p.thread_id) = (NEW.route, NEW.thread_id)
    AND (opening.route, opening.thread_id, opening.post_id) = (NEW.route, NEW.thread_id, opening_id)
    AND p.realm_id IS NOT NULL AND p.question IS NOT NULL
    AND p.directory_published IS DISTINCT FROM
      (thread_published AND opening.visibility = 'published'
        AND opening.availability = 'available' AND NOT opening.author_erased);
  RETURN NEW;
END;
$$;

-- migrate:down
CREATE OR REPLACE FUNCTION content.refresh_community_poll_directory() RETURNS trigger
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
