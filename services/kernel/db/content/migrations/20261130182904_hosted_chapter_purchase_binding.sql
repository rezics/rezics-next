-- migrate:up
CREATE TABLE content.hosted_chapter_purchase_binding (
  route integer NOT NULL,
  benefit_id uuid NOT NULL,
  benefit_kind text NOT NULL CHECK (benefit_kind IN ('content-post', 'content-edition')),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
  withdrawn boolean NOT NULL DEFAULT false,
  chapter_id uuid NOT NULL,
  creator_account_id uuid NOT NULL,
  work_id uuid NOT NULL,
  programme_id uuid NOT NULL,
  catalogue_id uuid NOT NULL,
  publication_revision_id uuid NOT NULL,
  occurrence_id uuid NOT NULL,
  body_language text NOT NULL CHECK (char_length(body_language) BETWEEN 1 AND 63),
  thread_id uuid NOT NULL,
  post_id uuid NOT NULL,
  body_revision_id uuid NOT NULL,
  body_sha256 bytea NOT NULL CHECK (octet_length(body_sha256) = 32),
  PRIMARY KEY (route, benefit_id),
  CHECK (benefit_kind <> 'content-post' OR benefit_id = post_id),
  CHECK (
    route = get_byte(uuid_send(benefit_id), 10) * 256 + get_byte(uuid_send(benefit_id), 11)
    AND substring(uuid_send(benefit_id) from 11 for 2) = substring(uuid_send(post_id) from 11 for 2)
    AND substring(uuid_send(post_id) from 11 for 2) = substring(uuid_send(thread_id) from 11 for 2)
    AND substring(uuid_send(post_id) from 11 for 2) = substring(uuid_send(body_revision_id) from 11 for 2)
    AND substring(uuid_send(catalogue_id) from 11 for 2) = substring(uuid_send(publication_revision_id) from 11 for 2)
    AND substring(uuid_send(catalogue_id) from 11 for 2) = substring(uuid_send(occurrence_id) from 11 for 2)
    AND substring(uuid_send(work_id) from 11 for 2) = substring(uuid_send(programme_id) from 11 for 2)
    AND substring(uuid_send(work_id) from 11 for 2) = substring(uuid_send(chapter_id) from 11 for 2)
  )
);

CREATE FUNCTION content.guard_hosted_chapter_purchase_binding() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A Hosted chapter purchase binding retains its revision lineage' USING ERRCODE = '23514';
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.revision <> 1 OR NEW.withdrawn THEN
      RAISE EXCEPTION 'Invalid initial Hosted chapter purchase binding' USING ERRCODE = '23514';
    END IF;
  ELSIF (NEW.route, NEW.benefit_id, NEW.benefit_kind) IS DISTINCT FROM
        (OLD.route, OLD.benefit_id, OLD.benefit_kind)
      OR NEW.revision <> OLD.revision + 1
      OR (OLD.benefit_kind = 'content-edition' AND
          (NEW.thread_id, NEW.post_id, NEW.body_revision_id, NEW.body_sha256)
          IS DISTINCT FROM (OLD.thread_id, OLD.post_id, OLD.body_revision_id, OLD.body_sha256))
  THEN
    RAISE EXCEPTION 'A Hosted chapter purchase binding requires an exact next revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER hosted_chapter_purchase_binding_guard BEFORE INSERT OR UPDATE OR DELETE
  ON content.hosted_chapter_purchase_binding FOR EACH ROW
  EXECUTE FUNCTION content.guard_hosted_chapter_purchase_binding();

-- migrate:down
DROP TABLE content.hosted_chapter_purchase_binding;
DROP FUNCTION content.guard_hosted_chapter_purchase_binding();
