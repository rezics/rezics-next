-- migrate:up
-- Independent v1 observations on the saved document text. Unknown word
-- boundaries do not suppress characters. A measured empty chapter has two zeros.
ALTER TABLE content.manuscript_revision
  ADD COLUMN character_count_v1 integer CHECK (character_count_v1 IS NULL OR
    (character_count_v1 >= 0 AND document_id <> catalogue_id AND availability = 'available')),
  ADD COLUMN word_count_v1 integer CHECK (word_count_v1 IS NULL OR
    (word_count_v1 >= 0 AND document_id <> catalogue_id AND availability = 'available'));

-- Only the current direct selection and its serial changes have an estimate.
-- A new selection replaces the aggregate without walking the outgoing Book.
CREATE TABLE content.hosted_manuscript_estimate (
  route integer NOT NULL,
  catalogue_id uuid NOT NULL,
  selection_id uuid NOT NULL,
  publication_id uuid NOT NULL,
  chapter_count bigint NOT NULL CHECK (chapter_count >= 0),
  character_count bigint NOT NULL CHECK (character_count >= 0),
  word_count bigint NOT NULL CHECK (word_count >= 0),
  missing_word_count bigint NOT NULL CHECK (missing_word_count BETWEEN 0 AND chapter_count),
  missing_character_count bigint NOT NULL CHECK (missing_character_count BETWEEN 0 AND chapter_count),
  PRIMARY KEY (route, catalogue_id),
  FOREIGN KEY (route, catalogue_id, publication_id)
    REFERENCES content.hosted_version_revision(route, catalogue_id, revision_id)
);

-- One reusable row per exact canonical revision. Several placements can
-- share the pin. A new direct selection can reuse a pin under its new ID.
CREATE TABLE content.hosted_manuscript_pin (
  route integer NOT NULL,
  catalogue_id uuid NOT NULL,
  document_id uuid NOT NULL,
  revision_id uuid NOT NULL,
  selection_id uuid NOT NULL,
  uses bigint NOT NULL CHECK (uses >= 0),
  restricted boolean NOT NULL,
  counted boolean NOT NULL,
  PRIMARY KEY (route, catalogue_id, document_id, revision_id),
  FOREIGN KEY (route, catalogue_id, document_id, revision_id)
    REFERENCES content.manuscript_revision(route, catalogue_id, document_id, revision_id)
);
CREATE UNIQUE INDEX hosted_manuscript_counted ON content.hosted_manuscript_pin
  (route,catalogue_id,selection_id,document_id) WHERE counted;
CREATE INDEX hosted_manuscript_eligible ON content.hosted_manuscript_pin
  (route,catalogue_id,selection_id,document_id,revision_id) WHERE uses > 0 AND NOT restricted;

-- Reconsider at most one chapter, even when a document is repeated many
-- times. Each probe seeks the current selection. No old release is scanned.
CREATE FUNCTION content.refresh_hosted_manuscript_count(home integer, book uuid, doc uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  selection uuid;
  previous_pin uuid;
  next_pin uuid;
  previous_characters integer;
  next_characters integer;
  previous_words integer;
  next_words integer;
BEGIN
  SELECT e.selection_id INTO selection
  FROM content.hosted_manuscript_estimate e
  WHERE e.route=home AND e.catalogue_id=book FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT p.revision_id,r.character_count_v1,r.word_count_v1
  INTO previous_pin,previous_characters,previous_words
  FROM content.hosted_manuscript_pin p
  JOIN content.manuscript_revision r USING (route,catalogue_id,document_id,revision_id)
  WHERE p.route=home AND p.catalogue_id=book AND p.selection_id=selection
    AND p.document_id=doc AND p.counted;

  -- A hold on the working head gates every released pin of that chapter.
  -- Exact holds are reflected in the eligible index by the trigger below.
  SELECT pin.revision_id,r.character_count_v1,r.word_count_v1
  INTO next_pin,next_characters,next_words
  FROM content.manuscript m
  JOIN content.manuscript_revision h ON (h.route,h.catalogue_id,h.document_id,h.revision_id)
    =(m.route,m.catalogue_id,m.document_id,m.head_revision_id)
  CROSS JOIN LATERAL (
    SELECT p.revision_id FROM content.hosted_manuscript_pin p
    WHERE p.route=home AND p.catalogue_id=book AND p.selection_id=selection
      AND p.document_id=doc AND p.uses>0 AND NOT p.restricted
    ORDER BY p.revision_id LIMIT 1
  ) pin
  JOIN content.manuscript_revision r ON (r.route,r.catalogue_id,r.document_id,r.revision_id)
    =(m.route,m.catalogue_id,m.document_id,pin.revision_id)
  WHERE m.route=home AND m.catalogue_id=book AND m.document_id=doc AND m.visibility='draft'
    AND NOT m.author_erased AND m.availability='available'
    AND h.availability='available' AND r.availability='available'
    AND NOT EXISTS (SELECT FROM content.manuscript_revision_restriction x
      WHERE x.route=home AND x.revision_id=m.head_revision_id AND x.lifted_at IS NULL);

  IF previous_pin IS NOT DISTINCT FROM next_pin THEN RETURN; END IF;
  UPDATE content.hosted_manuscript_pin SET counted=false
  WHERE route=home AND catalogue_id=book AND document_id=doc AND revision_id=previous_pin;
  UPDATE content.hosted_manuscript_pin SET counted=true
  WHERE route=home AND catalogue_id=book AND document_id=doc AND revision_id=next_pin;
  UPDATE content.hosted_manuscript_estimate
  SET chapter_count=chapter_count+(next_pin IS NOT NULL)::integer-(previous_pin IS NOT NULL)::integer,
      character_count=character_count+coalesce(next_characters,0)-coalesce(previous_characters,0),
      word_count=word_count+coalesce(next_words,0)-coalesce(previous_words,0),
      missing_character_count=missing_character_count
        +(next_pin IS NOT NULL AND next_characters IS NULL)::integer
        -(previous_pin IS NOT NULL AND previous_characters IS NULL)::integer,
      missing_word_count=missing_word_count
        +(next_pin IS NOT NULL AND next_words IS NULL)::integer
        -(previous_pin IS NOT NULL AND previous_words IS NULL)::integer
  WHERE route=home AND catalogue_id=book;
END;
$$;

CREATE FUNCTION content.refresh_manuscript_disclosure_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.document_id=NEW.catalogue_id THEN
    IF NEW.availability='erased' OR NEW.author_erased THEN
      DELETE FROM content.hosted_manuscript_estimate
      WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id;
    END IF;
    RETURN NULL;
  END IF;
  IF TG_TABLE_NAME='manuscript_revision_restriction' THEN
    UPDATE content.hosted_manuscript_pin SET restricted=(NEW.lifted_at IS NULL)
    WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id
      AND document_id=NEW.document_id AND revision_id=NEW.revision_id;
  ELSIF OLD.visibility=NEW.visibility AND OLD.availability=NEW.availability
    AND OLD.author_erased=NEW.author_erased AND NOT EXISTS (
      SELECT FROM content.manuscript_revision_restriction x
      WHERE x.route=NEW.route AND x.revision_id IN (OLD.head_revision_id,NEW.head_revision_id)
        AND x.lifted_at IS NULL
    ) THEN
    -- Ordinary private saves never repin a public chapter.
    RETURN NULL;
  END IF;
  PERFORM content.refresh_hosted_manuscript_count(NEW.route,NEW.catalogue_id,NEW.document_id);
  RETURN NULL;
END;
$$;

CREATE TRIGGER manuscript_estimate_disclosure
AFTER UPDATE OF visibility, availability, author_erased, head_revision_id ON content.manuscript
FOR EACH ROW WHEN (OLD.visibility IS DISTINCT FROM NEW.visibility OR OLD.availability IS DISTINCT FROM NEW.availability
  OR OLD.author_erased IS DISTINCT FROM NEW.author_erased OR OLD.head_revision_id IS DISTINCT FROM NEW.head_revision_id)
EXECUTE FUNCTION content.refresh_manuscript_disclosure_count();
CREATE TRIGGER manuscript_estimate_restriction
AFTER INSERT OR UPDATE OF lifted_at ON content.manuscript_revision_restriction
FOR EACH ROW WHEN (NEW.document_id<>NEW.catalogue_id)
EXECUTE FUNCTION content.refresh_manuscript_disclosure_count();

-- A point change never creates a partial aggregate after an unsupported
-- publication. Only the exact predecessor can advance the observation.
CREATE FUNCTION content.advance_manuscript_estimate(
  home integer, book uuid, previous_publication uuid, publication uuid,
  doc uuid, previous_revision uuid, revision uuid
) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
  selection uuid;
BEGIN
  UPDATE content.hosted_manuscript_estimate SET publication_id=publication
  WHERE route=home AND catalogue_id=book AND publication_id=previous_publication
  RETURNING selection_id INTO selection;
  IF NOT FOUND THEN RETURN false; END IF;
  IF previous_revision=revision THEN RETURN true; END IF;

  IF previous_revision IS NOT NULL THEN
    UPDATE content.hosted_manuscript_pin SET uses=uses-1
    WHERE route=home AND catalogue_id=book AND document_id=doc AND revision_id=previous_revision
      AND selection_id=selection AND uses>0;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Missing previous canonical manuscript pin' USING ERRCODE='23514';
    END IF;
  END IF;
  INSERT INTO content.hosted_manuscript_pin AS p
    (route,catalogue_id,document_id,revision_id,selection_id,uses,restricted,counted)
  VALUES (home,book,doc,revision,selection,1,false,false)
  ON CONFLICT (route,catalogue_id,document_id,revision_id) DO UPDATE SET
    selection_id=selection,
    uses=CASE WHEN p.selection_id=selection THEN p.uses+1 ELSE 1 END,
    counted=(p.selection_id=selection AND p.counted), restricted=false;
  PERFORM content.refresh_hosted_manuscript_count(home,book,doc);
  RETURN true;
END;
$$;

-- migrate:down
DROP FUNCTION content.advance_manuscript_estimate(integer,uuid,uuid,uuid,uuid,uuid,uuid);
DROP TRIGGER manuscript_estimate_restriction ON content.manuscript_revision_restriction;
DROP TRIGGER manuscript_estimate_disclosure ON content.manuscript;
DROP FUNCTION content.refresh_manuscript_disclosure_count();
DROP FUNCTION content.refresh_hosted_manuscript_count(integer,uuid,uuid);
DROP TABLE content.hosted_manuscript_pin;
DROP TABLE content.hosted_manuscript_estimate;
ALTER TABLE content.manuscript_revision DROP COLUMN word_count_v1, DROP COLUMN character_count_v1;
