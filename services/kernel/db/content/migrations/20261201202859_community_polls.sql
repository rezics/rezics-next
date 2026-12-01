-- migrate:up
CREATE TABLE content.community_poll (
  route integer NOT NULL,
  thread_id uuid NOT NULL,
  question text CHECK (char_length(question) BETWEEN 1 AND 500 AND btrim(question) <> ''),
  closes_at timestamptz,
  closed_at timestamptz,
  PRIMARY KEY (route, thread_id),
  FOREIGN KEY (route, thread_id) REFERENCES content.thread (route, thread_id)
);

CREATE TABLE content.community_poll_option (
  route integer NOT NULL,
  thread_id uuid NOT NULL,
  option_id uuid NOT NULL,
  ordinal smallint NOT NULL CHECK (ordinal BETWEEN 0 AND 15),
  label text,
  subject_id uuid,
  PRIMARY KEY (route, thread_id, option_id),
  UNIQUE (route, thread_id, ordinal),
  UNIQUE (route, thread_id, subject_id),
  FOREIGN KEY (route, thread_id) REFERENCES content.community_poll (route, thread_id),
  CHECK (num_nonnulls(label, subject_id) <= 1),
  CHECK (label IS NULL OR (char_length(label) BETWEEN 1 AND 200 AND btrim(label) <> '')),
  CHECK (route = (get_byte(uuid_send(option_id), 10) * 256 + get_byte(uuid_send(option_id), 11)))
);

CREATE TABLE content.community_poll_ballot (
  route integer NOT NULL,
  thread_id uuid NOT NULL,
  account_id uuid NOT NULL,
  option_id uuid,
  revision integer NOT NULL CHECK (revision > 0),
  PRIMARY KEY (route, thread_id, account_id),
  FOREIGN KEY (route, thread_id) REFERENCES content.community_poll (route, thread_id),
  FOREIGN KEY (route, thread_id, option_id) REFERENCES content.community_poll_option (route, thread_id, option_id)
);

CREATE TABLE content.community_poll_count (
  route integer NOT NULL,
  thread_id uuid NOT NULL,
  option_id uuid NOT NULL,
  shard smallint NOT NULL CHECK (shard BETWEEN 0 AND 31),
  count bigint NOT NULL CHECK (count >= 0),
  PRIMARY KEY (route, thread_id, option_id, shard),
  FOREIGN KEY (route, thread_id, option_id) REFERENCES content.community_poll_option (route, thread_id, option_id)
);

-- Preserve ballot and counter keys so each voter's privacy cleanup can still retire its own slot.
CREATE FUNCTION content.erase_community_poll_opening() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  WITH erased AS (
    UPDATE content.community_poll p SET question = NULL
    FROM content.thread t
    WHERE p.route = NEW.route AND p.thread_id = NEW.thread_id AND p.question IS NOT NULL
      AND t.route = NEW.route AND t.thread_id = NEW.thread_id AND t.first_post_id = NEW.post_id
    RETURNING p.route, p.thread_id
  )
  UPDATE content.community_poll_option o SET label = NULL, subject_id = NULL
  FROM erased p
  WHERE (o.route, o.thread_id) = (p.route, p.thread_id);
  RETURN NEW;
END;
$$;

CREATE TRIGGER post_erase_community_poll
AFTER UPDATE OF availability, purge_started_at, author_erased ON content.post
FOR EACH ROW WHEN (
  NEW.reply_to_post_id IS NULL AND (
    (NEW.author_erased AND NOT OLD.author_erased)
    OR (
      NEW.availability = 'erased' AND (NEW.deleted_at IS NULL OR NEW.purge_started_at IS NOT NULL)
      AND NOT (OLD.availability = 'erased' AND (OLD.deleted_at IS NULL OR OLD.purge_started_at IS NOT NULL))
    )
  )
)
EXECUTE FUNCTION content.erase_community_poll_opening();

-- migrate:down
DROP TRIGGER post_erase_community_poll ON content.post;
DROP FUNCTION content.erase_community_poll_opening();
DROP TABLE content.community_poll_count;
DROP TABLE content.community_poll_ballot;
DROP TABLE content.community_poll_option;
DROP TABLE content.community_poll;
