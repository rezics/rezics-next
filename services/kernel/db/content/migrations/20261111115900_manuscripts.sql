-- migrate:up
-- The opening is the Book identity. Chapter heads never select a public revision.
CREATE TABLE content.manuscript (
  route integer NOT NULL CHECK (route BETWEEN 0 AND 65535),
  catalogue_id uuid NOT NULL,
  document_id uuid NOT NULL,
  author_account_id uuid NOT NULL,
  head_revision_id uuid NOT NULL,
  -- Carry a public restriction through repeated private visibility copies.
  withdrawn_revision_id uuid CHECK (withdrawn_revision_id IS NULL OR catalogue_id=document_id),
  visibility text NOT NULL DEFAULT 'draft' CHECK (visibility IN ('draft','published','taken_down')),
  availability text NOT NULL DEFAULT 'available' CHECK (availability IN ('available','erased')),
  author_erased boolean NOT NULL DEFAULT false,
  security_revision bigint NOT NULL DEFAULT 1 CHECK (security_revision > 0),
  created_at timestamptz NOT NULL DEFAULT transaction_timestamp() CHECK (isfinite(created_at)),
  updated_at timestamptz NOT NULL DEFAULT transaction_timestamp() CHECK (isfinite(updated_at)),
  PRIMARY KEY (route,catalogue_id,document_id),
  UNIQUE (route,document_id),
  FOREIGN KEY (route,catalogue_id) REFERENCES content.manuscript(route,document_id),
  CHECK (route=get_byte(uuid_send(author_account_id),10)*256+get_byte(uuid_send(author_account_id),11)),
  CHECK (route=get_byte(uuid_send(document_id),10)*256+get_byte(uuid_send(document_id),11)),
  CHECK (visibility <> 'published' OR catalogue_id=document_id)
);

CREATE INDEX manuscript_author ON content.manuscript(route,author_account_id,catalogue_id,document_id);
CREATE INDEX manuscript_chapters ON content.manuscript(route,catalogue_id,updated_at DESC,document_id DESC)
  WHERE document_id<>catalogue_id;

CREATE TABLE content.manuscript_revision (
  route integer NOT NULL,
  catalogue_id uuid NOT NULL,
  document_id uuid NOT NULL,
  revision_id uuid NOT NULL,
  -- Captured under the document lock when the revision is inserted.
  base_security_revision bigint NOT NULL CHECK (base_security_revision > 0),
  title text,
  body bytea COMPRESSION lz4,
  body_sha256 bytea,
  licence text,
  subject_ids uuid[] NOT NULL,
  media_ids uuid[] NOT NULL,
  availability text NOT NULL DEFAULT 'available' CHECK (availability IN ('available','erased')),
  recorded_transaction_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT transaction_timestamp() CHECK (isfinite(recorded_at)),
  PRIMARY KEY (route,catalogue_id,document_id,revision_id),
  UNIQUE (route,revision_id),
  FOREIGN KEY (route,catalogue_id,document_id) REFERENCES content.manuscript(route,catalogue_id,document_id),
  CHECK (route=get_byte(uuid_send(revision_id),10)*256+get_byte(uuid_send(revision_id),11)),
  CHECK (octet_length(body) BETWEEN 1 AND 2097152),
  CHECK (body_sha256 IS NOT DISTINCT FROM sha256(body)),
  CHECK (char_length(title) BETWEEN 1 AND 256 AND btrim(title)<>''),
  CHECK (char_length(licence) BETWEEN 1 AND 128 AND licence ~ '^[A-Za-z0-9.+-]+$'),
  CHECK (cardinality(subject_ids)<=128 AND array_position(subject_ids,NULL) IS NULL),
  CHECK (cardinality(media_ids)<=32 AND array_position(media_ids,NULL) IS NULL),
  CHECK ((availability='available' AND title IS NOT NULL AND body IS NOT NULL AND licence IS NOT NULL)
      OR (availability='erased' AND title IS NULL AND body IS NULL AND licence IS NULL
          AND cardinality(subject_ids)=0 AND cardinality(media_ids)=0))
);

CREATE INDEX manuscript_history
  ON content.manuscript_revision(route,catalogue_id,document_id,recorded_at DESC,revision_id DESC);

ALTER TABLE content.manuscript ADD CONSTRAINT manuscript_head_fk
  FOREIGN KEY (route,catalogue_id,document_id,head_revision_id)
  REFERENCES content.manuscript_revision(route,catalogue_id,document_id,revision_id)
  DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT manuscript_withdrawal_fk
  FOREIGN KEY (route,catalogue_id,document_id,withdrawn_revision_id)
  REFERENCES content.manuscript_revision(route,catalogue_id,document_id,revision_id);

CREATE TABLE content.manuscript_revision_restriction (
  route integer NOT NULL,
  decision_id uuid NOT NULL,
  catalogue_id uuid NOT NULL,
  document_id uuid NOT NULL,
  revision_id uuid NOT NULL,
  mode text NOT NULL CHECK (mode IN ('public','hard')),
  security_revision bigint NOT NULL CHECK (security_revision>0),
  restricted_at timestamptz NOT NULL DEFAULT transaction_timestamp() CHECK (isfinite(restricted_at)),
  lifted_at timestamptz CHECK (isfinite(lifted_at)),
  PRIMARY KEY (route,decision_id),
  FOREIGN KEY (route,decision_id) REFERENCES content.moderation_decision(route,decision_id),
  FOREIGN KEY (route,catalogue_id,document_id,revision_id)
    REFERENCES content.manuscript_revision(route,catalogue_id,document_id,revision_id)
);

CREATE UNIQUE INDEX manuscript_revision_restriction_live
  ON content.manuscript_revision_restriction(route,revision_id) WHERE lifted_at IS NULL;

CREATE FUNCTION content.guard_manuscript_restriction() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD.lifted_at IS NULL AND NEW.lifted_at IS NOT NULL
     AND (to_jsonb(NEW)-'lifted_at')=(to_jsonb(OLD)-'lifted_at') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Manuscript restrictions may only be lifted' USING ERRCODE='23514';
END;
$$;
CREATE TRIGGER manuscript_restriction_immutable BEFORE UPDATE OR DELETE ON content.manuscript_revision_restriction
  FOR EACH ROW EXECUTE FUNCTION content.guard_manuscript_restriction();

CREATE FUNCTION content.guard_manuscript() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    RAISE EXCEPTION 'Manuscript identity survives erasure' USING ERRCODE='23514';
  END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.visibility<>'draft' OR NEW.availability<>'available' OR NEW.author_erased OR NEW.withdrawn_revision_id IS NOT NULL THEN
      RAISE EXCEPTION 'A manuscript starts as a private draft' USING ERRCODE='23514';
    END IF;
    IF NEW.catalogue_id<>NEW.document_id THEN
      PERFORM FROM content.manuscript m
       WHERE m.route=NEW.route AND m.catalogue_id=NEW.catalogue_id AND m.document_id=NEW.catalogue_id
         AND m.author_account_id=NEW.author_account_id AND m.availability='available'
         AND NOT m.author_erased AND m.visibility<>'taken_down' FOR SHARE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Chapter requires its own live opening' USING ERRCODE='23514';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF ROW(NEW.route,NEW.catalogue_id,NEW.document_id,NEW.author_account_id,NEW.created_at)
     IS DISTINCT FROM ROW(OLD.route,OLD.catalogue_id,OLD.document_id,OLD.author_account_id,OLD.created_at)
     OR NEW.withdrawn_revision_id IS DISTINCT FROM OLD.withdrawn_revision_id
     OR NEW.security_revision<OLD.security_revision
     OR (NEW.security_revision=OLD.security_revision AND
         ROW(NEW.head_revision_id,NEW.visibility,NEW.availability,NEW.author_erased)
         IS DISTINCT FROM ROW(OLD.head_revision_id,OLD.visibility,OLD.availability,OLD.author_erased)) THEN
    RAISE EXCEPTION 'Manuscript identity is fixed and changes require a new security revision' USING ERRCODE='23514';
  END IF;
  IF (OLD.availability='erased' AND NEW.availability<>'erased')
     OR (OLD.author_erased AND NOT NEW.author_erased)
     OR ((OLD.availability='erased' OR OLD.author_erased)
         AND ROW(NEW.head_revision_id,NEW.visibility) IS DISTINCT FROM ROW(OLD.head_revision_id,OLD.visibility)) THEN
    RAISE EXCEPTION 'Manuscript erasure is irreversible' USING ERRCODE='23514';
  END IF;
  IF NEW.head_revision_id<>OLD.head_revision_id AND
     (NEW.availability<>'available' OR NEW.author_erased OR 'taken_down' IN (OLD.visibility,NEW.visibility)) THEN
    RAISE EXCEPTION 'An unavailable manuscript cannot change head' USING ERRCODE='23514';
  END IF;

  -- Each head change advances security_revision. A retained validator cannot become
  -- current again, even if a visibility round trip preserved every byte.
  IF NEW.head_revision_id<>OLD.head_revision_id AND NOT EXISTS (
    SELECT FROM content.manuscript_revision r
     WHERE r.route=OLD.route AND r.catalogue_id=OLD.catalogue_id AND r.document_id=OLD.document_id
       AND r.revision_id=NEW.head_revision_id AND r.base_security_revision=OLD.security_revision
       AND r.availability='available'
  ) THEN
    RAISE EXCEPTION 'Manuscript head requires a fresh revision' USING ERRCODE='23514';
  END IF;

  -- Author visibility changes copy the observed head. Moderation only hides or restores it.
  IF NEW.availability='available' AND NOT NEW.author_erased
     AND 'taken_down' NOT IN (OLD.visibility,NEW.visibility)
     AND ('published' IN (OLD.visibility,NEW.visibility) OR OLD.withdrawn_revision_id IS NOT NULL)
     AND (NEW.visibility<>OLD.visibility OR NEW.head_revision_id<>OLD.head_revision_id) THEN
    PERFORM FROM content.manuscript_revision a JOIN content.manuscript_revision b
      USING (route,catalogue_id,document_id)
     WHERE a.route=OLD.route AND a.catalogue_id=OLD.catalogue_id AND a.document_id=OLD.document_id
       AND a.revision_id=OLD.head_revision_id AND b.revision_id=NEW.head_revision_id
       AND a.revision_id<>b.revision_id AND a.availability='available' AND b.availability='available'
       AND ROW(a.title,a.body_sha256,a.licence,a.subject_ids,a.media_ids)
           = ROW(b.title,b.body_sha256,b.licence,b.subject_ids,b.media_ids);
    IF NOT FOUND AND 'published' IN (OLD.visibility,NEW.visibility) THEN
      RAISE EXCEPTION 'Withdraw the opening before editing it' USING ERRCODE='23514';
    END IF;
    -- Saving another identical draft must not shed a live restriction on the withdrawn opening.
    NEW.withdrawn_revision_id := CASE WHEN FOUND AND NEW.visibility='draft'
      THEN coalesce(OLD.withdrawn_revision_id,OLD.head_revision_id) END;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER manuscript_lifecycle BEFORE INSERT OR UPDATE OR DELETE ON content.manuscript
  FOR EACH ROW EXECUTE FUNCTION content.guard_manuscript();

CREATE FUNCTION content.guard_manuscript_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' AND NEW.availability='available' THEN
    SELECT d.security_revision INTO NEW.base_security_revision
      FROM content.manuscript d JOIN content.manuscript o USING (route,catalogue_id)
     WHERE d.route=NEW.route AND d.catalogue_id=NEW.catalogue_id AND d.document_id=NEW.document_id
       AND o.document_id=NEW.catalogue_id AND d.availability='available' AND o.availability='available'
       AND NOT d.author_erased AND NOT o.author_erased AND 'taken_down' NOT IN (d.visibility,o.visibility)
     FOR SHARE OF d,o;
    IF FOUND THEN RETURN NEW; END IF;
  ELSIF TG_OP='UPDATE' AND OLD.availability='available' AND NEW.availability='erased'
    AND ROW(OLD.route,OLD.catalogue_id,OLD.document_id,OLD.revision_id,OLD.base_security_revision,
            OLD.recorded_transaction_id,OLD.recorded_at)
      IS NOT DISTINCT FROM
        ROW(NEW.route,NEW.catalogue_id,NEW.document_id,NEW.revision_id,NEW.base_security_revision,
            NEW.recorded_transaction_id,NEW.recorded_at)
    AND EXISTS (SELECT FROM content.manuscript d
                 WHERE d.route=OLD.route AND d.catalogue_id=OLD.catalogue_id AND d.document_id=OLD.document_id
                   AND d.availability='erased') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'A manuscript revision is immutable until explicit erasure' USING ERRCODE='23514';
END;
$$;

CREATE TRIGGER manuscript_revision_immutable BEFORE INSERT OR UPDATE OR DELETE ON content.manuscript_revision
  FOR EACH ROW EXECUTE FUNCTION content.guard_manuscript_revision();

-- migrate:down
-- Forward only. Manuscript identities and historical pins must survive.
