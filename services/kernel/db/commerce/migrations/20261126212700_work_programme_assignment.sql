-- migrate:up
CREATE TABLE commerce.work_programme_assignment (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  work_id uuid NOT NULL,
  programme_id uuid NOT NULL,
  assignment_id uuid NOT NULL,
  catalogue_id uuid NOT NULL,
  publication_revision_id uuid NOT NULL,
  occurrence_id uuid NOT NULL,
  body_language text NOT NULL CHECK (char_length(body_language) BETWEEN 1 AND 63),
  target_post_id uuid NOT NULL,
  target_revision_id uuid NOT NULL,
  target_sha256 text NOT NULL CHECK (target_sha256 ~ '^[a-f0-9]{64}$'),
  state text NOT NULL CHECK (state IN ('eligible', 'revoked')),
  revision bigint NOT NULL CHECK (revision > 0),
  CONSTRAINT work_programme_assignment_pkey PRIMARY KEY
    (route, work_id, programme_id, catalogue_id, publication_revision_id, occurrence_id, body_language),
  CONSTRAINT work_programme_assignment_identity UNIQUE (route, assignment_id),
  CONSTRAINT work_programme_assignment_home CHECK (
    route = get_byte(uuid_send(work_id), 10) * 256 + get_byte(uuid_send(work_id), 11)
    AND route = get_byte(uuid_send(programme_id), 10) * 256 + get_byte(uuid_send(programme_id), 11)
    AND route = get_byte(uuid_send(assignment_id), 10) * 256 + get_byte(uuid_send(assignment_id), 11)
  ),
  CONSTRAINT work_programme_assignment_content_home CHECK (
    substring(uuid_send(catalogue_id) from 11 for 2) = substring(uuid_send(publication_revision_id) from 11 for 2)
    AND substring(uuid_send(catalogue_id) from 11 for 2) = substring(uuid_send(occurrence_id) from 11 for 2)
    AND substring(uuid_send(target_post_id) from 11 for 2) = substring(uuid_send(target_revision_id) from 11 for 2)
  )
);

CREATE FUNCTION commerce.guard_work_programme_assignment() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Work programme assignment retains its revocation lineage' USING ERRCODE = '23514';
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.revision <> 1 OR NEW.state <> 'eligible' THEN
      RAISE EXCEPTION 'Invalid initial Work programme assignment' USING ERRCODE = '23514';
    END IF;
  ELSIF (NEW.route, NEW.work_id, NEW.programme_id, NEW.assignment_id, NEW.catalogue_id,
         NEW.publication_revision_id, NEW.occurrence_id, NEW.body_language,
         NEW.target_post_id, NEW.target_revision_id, NEW.target_sha256)
        IS DISTINCT FROM
        (OLD.route, OLD.work_id, OLD.programme_id, OLD.assignment_id, OLD.catalogue_id,
         OLD.publication_revision_id, OLD.occurrence_id, OLD.body_language,
         OLD.target_post_id, OLD.target_revision_id, OLD.target_sha256)
        OR NEW.state = OLD.state OR NEW.revision <> OLD.revision + 1 THEN
    RAISE EXCEPTION 'Work programme assignment requires an exact next lifecycle revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER work_programme_assignment_guard BEFORE INSERT OR UPDATE OR DELETE
  ON commerce.work_programme_assignment FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_programme_assignment();

-- migrate:down
DROP TABLE commerce.work_programme_assignment;
DROP FUNCTION commerce.guard_work_programme_assignment();
