-- migrate:up
CREATE TABLE content.protected_work_placement (
  route integer NOT NULL,
  catalogue_id uuid NOT NULL,
  publication_revision_id uuid NOT NULL,
  occurrence_id uuid NOT NULL,
  body_language text NOT NULL CHECK (char_length(body_language) BETWEEN 1 AND 63),
  work_id uuid NOT NULL,
  programme_id uuid NOT NULL,
  thread_id uuid NOT NULL,
  post_id uuid NOT NULL,
  revision_id uuid NOT NULL,
  body_sha256 bytea NOT NULL CHECK (octet_length(body_sha256) = 32),
  withdrawn boolean NOT NULL DEFAULT false,
  PRIMARY KEY (route, catalogue_id, publication_revision_id, occurrence_id, body_language),
  CONSTRAINT protected_work_placement_home CHECK (
    route = get_byte(uuid_send(catalogue_id), 10) * 256 + get_byte(uuid_send(catalogue_id), 11)
    AND substring(uuid_send(catalogue_id) from 11 for 2) = substring(uuid_send(publication_revision_id) from 11 for 2)
    AND substring(uuid_send(catalogue_id) from 11 for 2) = substring(uuid_send(occurrence_id) from 11 for 2)
  ),
  CONSTRAINT protected_work_placement_target CHECK (
    substring(uuid_send(work_id) from 11 for 2) = substring(uuid_send(programme_id) from 11 for 2)
    AND substring(uuid_send(thread_id) from 11 for 2) = substring(uuid_send(post_id) from 11 for 2)
    AND substring(uuid_send(post_id) from 11 for 2) = substring(uuid_send(revision_id) from 11 for 2)
  )
);

CREATE FUNCTION content.guard_protected_work_placement() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A protected placement retains its withdrawal' USING ERRCODE = '23514';
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.withdrawn THEN
      RAISE EXCEPTION 'A protected placement must start published' USING ERRCODE = '23514';
    END IF;
  ELSIF OLD.withdrawn OR NOT NEW.withdrawn OR
    (to_jsonb(NEW) - 'withdrawn') IS DISTINCT FROM (to_jsonb(OLD) - 'withdrawn')
  THEN
    RAISE EXCEPTION 'A protected placement may only be withdrawn' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER protected_work_placement_guard
BEFORE INSERT OR UPDATE OR DELETE ON content.protected_work_placement
FOR EACH ROW EXECUTE FUNCTION content.guard_protected_work_placement();

-- migrate:down
DROP TABLE content.protected_work_placement;
DROP FUNCTION content.guard_protected_work_placement();
