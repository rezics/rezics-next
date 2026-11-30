-- migrate:up
CREATE TABLE content.protected_work_release_source_consent (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  consent_id uuid NOT NULL,
  work_id uuid NOT NULL,
  programme_id uuid NOT NULL,
  catalogue_id uuid NOT NULL,
  publication_revision_id uuid NOT NULL,
  occurrence_id uuid NOT NULL,
  body_language text NOT NULL CHECK (char_length(body_language) BETWEEN 1 AND 63),
  thread_id uuid NOT NULL,
  post_id uuid NOT NULL,
  revision_id uuid NOT NULL,
  body_sha256 bytea NOT NULL CHECK (octet_length(body_sha256) = 32),
  source_post_transaction_id uuid NOT NULL,
  source_thread_transaction_id uuid NOT NULL,
  source_post_security_revision bigint NOT NULL CHECK (source_post_security_revision >= 0),
  source_thread_security_revision bigint NOT NULL CHECK (source_thread_security_revision >= 0),
  state text NOT NULL CHECK (state IN ('issued', 'revoked')),
  consent_revision bigint NOT NULL CHECK (consent_revision > 0),
  CONSTRAINT protected_work_release_source_consent_pkey PRIMARY KEY (route, consent_id),
  CONSTRAINT protected_work_release_source_consent_binding UNIQUE
    (route, work_id, programme_id, catalogue_id, publication_revision_id, occurrence_id, body_language),
  CONSTRAINT protected_work_release_source_consent_revision_fkey
    FOREIGN KEY (route, revision_id) REFERENCES content.revision(route, revision_id) ON DELETE CASCADE,
  CONSTRAINT protected_work_release_source_consent_home CHECK (
    route = get_byte(uuid_send(consent_id), 10) * 256 + get_byte(uuid_send(consent_id), 11)
    AND route = get_byte(uuid_send(thread_id), 10) * 256 + get_byte(uuid_send(thread_id), 11)
    AND route = get_byte(uuid_send(post_id), 10) * 256 + get_byte(uuid_send(post_id), 11)
    AND route = get_byte(uuid_send(revision_id), 10) * 256 + get_byte(uuid_send(revision_id), 11)
  ),
  CONSTRAINT protected_work_release_source_consent_foreign_homes CHECK (
    substring(uuid_send(work_id) from 11 for 2) = substring(uuid_send(programme_id) from 11 for 2)
    AND substring(uuid_send(catalogue_id) from 11 for 2) = substring(uuid_send(publication_revision_id) from 11 for 2)
    AND substring(uuid_send(catalogue_id) from 11 for 2) = substring(uuid_send(occurrence_id) from 11 for 2)
  )
);

CREATE FUNCTION content.guard_protected_work_release_source_consent() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.consent_revision <> 1 OR NEW.state <> 'issued' THEN
      RAISE EXCEPTION 'Invalid initial protected source consent' USING ERRCODE = '23514';
    END IF;
  ELSIF (to_jsonb(NEW) - 'state' - 'consent_revision') IS DISTINCT FROM
        (to_jsonb(OLD) - 'state' - 'consent_revision')
        OR NEW.state = OLD.state OR NEW.consent_revision <> OLD.consent_revision + 1 THEN
    RAISE EXCEPTION 'Protected source consent requires an exact next lifecycle revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER protected_work_release_source_consent_guard BEFORE INSERT OR UPDATE
  ON content.protected_work_release_source_consent FOR EACH ROW
  EXECUTE FUNCTION content.guard_protected_work_release_source_consent();

-- migrate:down
DROP TABLE content.protected_work_release_source_consent;
DROP FUNCTION content.guard_protected_work_release_source_consent();
