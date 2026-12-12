-- migrate:up
-- Only a locator on the Subject home. Keep the last withdrawal even if it
-- arrives before the corresponding publication. No opening metadata is copied.
CREATE TABLE content.hosted_catalogue_subject (
  route integer NOT NULL,
  subject_id uuid NOT NULL,
  catalogue_id uuid NOT NULL,
  active boolean NOT NULL,
  source_epoch integer NOT NULL CHECK (source_epoch > 0),
  source_position bigint NOT NULL CHECK (source_position > 0),
  PRIMARY KEY (route, subject_id, catalogue_id),
  CHECK (route = get_byte(uuid_send(subject_id), 10) * 256 + get_byte(uuid_send(subject_id), 11))
);
CREATE INDEX hosted_catalogue_subject_page_idx
  ON content.hosted_catalogue_subject (route, subject_id, catalogue_id) WHERE active;

-- A Post anchor's Subject list freezes at its first publication pointer,
-- including a withdrawal. Index only the direct, same-route references.
CREATE TABLE content.hosted_post_subject (
  route integer NOT NULL,
  subject_id uuid NOT NULL,
  thread_id uuid NOT NULL,
  PRIMARY KEY (route, subject_id, thread_id),
  CHECK (route = get_byte(uuid_send(subject_id), 10) * 256 + get_byte(uuid_send(subject_id), 11)),
  FOREIGN KEY (route, thread_id) REFERENCES content.thread(route, thread_id)
);

CREATE FUNCTION content.index_hosted_post_subject() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO content.hosted_post_subject (route, subject_id, thread_id)
  SELECT NEW.route, ref.subject_id, NEW.thread_id
  FROM content.post p
  JOIN content.revision r
    ON (r.route,r.thread_id,r.post_id,r.revision_id) = (p.route,p.thread_id,p.post_id,p.head_revision_id)
  CROSS JOIN LATERAL unnest(r.subject_ids) ref(subject_id)
  WHERE (p.route,p.thread_id,p.post_id) = (NEW.route,NEW.thread_id,NEW.catalogue_id)
    AND NEW.route = get_byte(uuid_send(ref.subject_id), 10) * 256 + get_byte(uuid_send(ref.subject_id), 11)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER hosted_post_subject_first_release AFTER UPDATE OF publication_id ON content.hosted_catalogue
  FOR EACH ROW WHEN (NEW.thread_id IS NOT NULL AND OLD.publication_id IS NULL AND NEW.publication_id IS NOT NULL)
  EXECUTE FUNCTION content.index_hosted_post_subject();

CREATE INDEX hosted_thread_catalogue_page_idx ON content.hosted_catalogue (route, thread_id, catalogue_id)
  WHERE thread_id IS NOT NULL AND publication_id IS NOT NULL;

-- migrate:down
DROP INDEX content.hosted_thread_catalogue_page_idx;
DROP TRIGGER hosted_post_subject_first_release ON content.hosted_catalogue;
DROP FUNCTION content.index_hosted_post_subject();
DROP TABLE content.hosted_post_subject;
DROP TABLE content.hosted_catalogue_subject;
