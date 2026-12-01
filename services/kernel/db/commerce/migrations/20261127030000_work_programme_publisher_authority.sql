-- migrate:up
CREATE TABLE commerce.work_programme_publisher_authority (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  work_id uuid NOT NULL,
  programme_id uuid NOT NULL,
  authority_id uuid NOT NULL,
  catalogue_id uuid NOT NULL,
  publication_revision_id uuid NOT NULL,
  occurrence_id uuid NOT NULL,
  body_language text NOT NULL CHECK (char_length(body_language) BETWEEN 1 AND 63),
  target_post_id uuid NOT NULL,
  target_revision_id uuid NOT NULL,
  target_sha256 text NOT NULL CHECK (target_sha256 ~ '^[a-f0-9]{64}$'),
  state text NOT NULL CHECK (state IN ('authorized', 'revoked')),
  revision bigint NOT NULL CHECK (revision > 0),
  CONSTRAINT work_programme_publisher_authority_pkey PRIMARY KEY (route, authority_id),
  CONSTRAINT work_programme_publisher_authority_binding UNIQUE
    (route, authority_id, work_id, programme_id, catalogue_id, publication_revision_id, occurrence_id,
     body_language, target_post_id, target_revision_id, target_sha256),
  CONSTRAINT work_programme_publisher_authority_home CHECK (
    route = get_byte(uuid_send(work_id), 10) * 256 + get_byte(uuid_send(work_id), 11)
    AND route = get_byte(uuid_send(programme_id), 10) * 256 + get_byte(uuid_send(programme_id), 11)
    AND route = get_byte(uuid_send(authority_id), 10) * 256 + get_byte(uuid_send(authority_id), 11)
  ),
  CONSTRAINT work_programme_publisher_authority_content_home CHECK (
    substring(uuid_send(catalogue_id) from 11 for 2) = substring(uuid_send(publication_revision_id) from 11 for 2)
    AND substring(uuid_send(catalogue_id) from 11 for 2) = substring(uuid_send(occurrence_id) from 11 for 2)
    AND substring(uuid_send(target_post_id) from 11 for 2) = substring(uuid_send(target_revision_id) from 11 for 2)
  )
);

CREATE FUNCTION commerce.guard_work_programme_publisher_authority() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Work programme publisher authority retains its revocation lineage' USING ERRCODE = '23514';
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.revision <> 1 OR NEW.state <> 'authorized' THEN
      RAISE EXCEPTION 'Invalid initial Work programme publisher authority' USING ERRCODE = '23514';
    END IF;
  ELSIF (NEW.route, NEW.work_id, NEW.programme_id, NEW.authority_id, NEW.catalogue_id,
         NEW.publication_revision_id, NEW.occurrence_id, NEW.body_language,
         NEW.target_post_id, NEW.target_revision_id, NEW.target_sha256)
        IS DISTINCT FROM
        (OLD.route, OLD.work_id, OLD.programme_id, OLD.authority_id, OLD.catalogue_id,
         OLD.publication_revision_id, OLD.occurrence_id, OLD.body_language,
         OLD.target_post_id, OLD.target_revision_id, OLD.target_sha256)
        OR NEW.state = OLD.state OR NEW.revision <> OLD.revision + 1 THEN
    RAISE EXCEPTION 'Work programme publisher authority requires an exact next lifecycle revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER work_programme_publisher_authority_guard BEFORE INSERT OR UPDATE OR DELETE
  ON commerce.work_programme_publisher_authority FOR EACH ROW EXECUTE FUNCTION commerce.guard_work_programme_publisher_authority();


-- The assignment candidate is unpublished. Previously installed, unauthorised fixtures may remain
-- as audit rows but cannot be read or restored without an explicit separately provisioned authority.
ALTER TABLE commerce.work_programme_assignment
  ADD COLUMN publisher_authority_id uuid,
  ADD COLUMN publisher_authority_revision bigint,
  ADD CONSTRAINT work_programme_assignment_publisher_binding
    FOREIGN KEY
      (route, publisher_authority_id, work_id, programme_id, catalogue_id, publication_revision_id,
       occurrence_id, body_language, target_post_id, target_revision_id, target_sha256)
    REFERENCES commerce.work_programme_publisher_authority
      (route, authority_id, work_id, programme_id, catalogue_id, publication_revision_id,
       occurrence_id, body_language, target_post_id, target_revision_id, target_sha256),
  ADD CONSTRAINT work_programme_assignment_publisher_revision CHECK (
    (publisher_authority_id IS NULL AND publisher_authority_revision IS NULL)
    OR (publisher_authority_id IS NOT NULL AND publisher_authority_revision IS NOT NULL AND publisher_authority_revision > 0)
  );

CREATE FUNCTION commerce.require_work_programme_publisher_authority() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.publisher_authority_id IS DISTINCT FROM OLD.publisher_authority_id
       OR (NEW.state = 'revoked' AND NEW.publisher_authority_revision IS DISTINCT FROM OLD.publisher_authority_revision) THEN
      RAISE EXCEPTION 'Work programme assignment retains its exact publisher authority' USING ERRCODE = '23514';
    END IF;
  END IF;
  -- Revoking the assignment must remain possible after the publisher authority is already revoked.
  IF NEW.state = 'eligible' THEN
    -- Only co-routed Work-home rows are locked. A revocation cannot slip between the point
    -- observation and commit; unrelated Content/account owners are never locked here.
    PERFORM 1
    FROM commerce.work_programme_publisher_authority AS authority
    WHERE authority.route = NEW.route AND authority.authority_id = NEW.publisher_authority_id
      AND authority.revision = NEW.publisher_authority_revision AND authority.state = 'authorized'
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Work programme assignment requires current exact publisher authority' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER work_programme_assignment_publisher
  BEFORE INSERT OR UPDATE ON commerce.work_programme_assignment
  FOR EACH ROW EXECUTE FUNCTION commerce.require_work_programme_publisher_authority();

-- migrate:down
DROP TRIGGER work_programme_assignment_publisher ON commerce.work_programme_assignment;
DROP FUNCTION commerce.require_work_programme_publisher_authority();
ALTER TABLE commerce.work_programme_assignment DROP COLUMN publisher_authority_revision, DROP COLUMN publisher_authority_id;
DROP TABLE commerce.work_programme_publisher_authority;
DROP FUNCTION commerce.guard_work_programme_publisher_authority();
