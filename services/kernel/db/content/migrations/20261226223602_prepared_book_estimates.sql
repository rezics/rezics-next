-- migrate:up
-- A live selection and any number of private builds can share the same exact
-- revision. Key changes, winner probes and retirement by the whole generation.
ALTER TABLE content.hosted_manuscript_pin
  DROP CONSTRAINT hosted_manuscript_pin_pkey,
  ADD PRIMARY KEY (route,catalogue_id,selection_id,document_id,revision_id);
CREATE INDEX hosted_manuscript_pin_erasure ON content.hosted_manuscript_pin
  (route,catalogue_id,document_id,revision_id,selection_id);

CREATE TABLE content.hosted_manuscript_candidate (
  route integer NOT NULL,
  catalogue_id uuid NOT NULL,
  generation_id uuid NOT NULL,
  generation_sequence bigint NOT NULL DEFAULT 0 CHECK (generation_sequence>=0),
  canonical_uses bigint NOT NULL DEFAULT 0 CHECK (canonical_uses>=0),
  chapter_count bigint NOT NULL DEFAULT 0 CHECK (chapter_count BETWEEN 0 AND canonical_uses),
  character_count bigint NOT NULL DEFAULT 0 CHECK (character_count>=0),
  word_count bigint NOT NULL DEFAULT 0 CHECK (word_count>=0),
  missing_character_count bigint NOT NULL DEFAULT 0 CHECK (missing_character_count BETWEEN 0 AND chapter_count),
  missing_word_count bigint NOT NULL DEFAULT 0 CHECK (missing_word_count BETWEEN 0 AND chapter_count),
  PRIMARY KEY (route,catalogue_id,generation_id),
  FOREIGN KEY (route,catalogue_id,generation_id)
    REFERENCES content.hosted_tree_generation(route,catalogue_id,generation_id)
);

-- Callers lock the public summary or the private generation before changing
-- uses. The partial indexes bound both probes even for a much repeated chapter.
CREATE FUNCTION content.select_manuscript_pin(home integer, book uuid, selection uuid, doc uuid, eligible boolean)
RETURNS TABLE(chapters integer, characters integer, words integer, missing_characters integer, missing_words integer)
LANGUAGE plpgsql ROWS 1 AS $$
DECLARE
  previous_pin uuid;
  next_pin uuid;
  previous_characters integer;
  next_characters integer;
  previous_words integer;
  next_words integer;
BEGIN
  SELECT p.revision_id INTO previous_pin
  FROM content.hosted_manuscript_pin p
  WHERE p.route=home AND p.catalogue_id=book AND p.selection_id=selection AND p.document_id=doc AND p.counted;

  IF eligible THEN
    SELECT p.revision_id INTO next_pin FROM content.hosted_manuscript_pin p
    WHERE p.route=home AND p.catalogue_id=book AND p.selection_id=selection
      AND p.document_id=doc AND p.uses>0 AND NOT p.restricted
    ORDER BY p.revision_id LIMIT 1;
  END IF;
  IF previous_pin IS NOT DISTINCT FROM next_pin THEN RETURN; END IF;
  IF previous_pin IS NOT NULL THEN
    SELECT character_count_v1,word_count_v1 INTO STRICT previous_characters,previous_words
    FROM content.manuscript_revision
    WHERE route=home AND catalogue_id=book AND document_id=doc AND revision_id=previous_pin;
    UPDATE content.hosted_manuscript_pin SET counted=false
    WHERE route=home AND catalogue_id=book AND selection_id=selection AND document_id=doc AND revision_id=previous_pin;
  END IF;
  IF next_pin IS NOT NULL THEN
    SELECT character_count_v1,word_count_v1 INTO STRICT next_characters,next_words
    FROM content.manuscript_revision
    WHERE route=home AND catalogue_id=book AND document_id=doc AND revision_id=next_pin AND availability='available';
    UPDATE content.hosted_manuscript_pin SET counted=true
    WHERE route=home AND catalogue_id=book AND selection_id=selection AND document_id=doc AND revision_id=next_pin;
  END IF;
  RETURN QUERY SELECT
    (next_pin IS NOT NULL)::integer-(previous_pin IS NOT NULL)::integer,
    coalesce(next_characters,0)-coalesce(previous_characters,0),
    coalesce(next_words,0)-coalesce(previous_words,0),
    (next_pin IS NOT NULL AND next_characters IS NULL)::integer
      -(previous_pin IS NOT NULL AND previous_characters IS NULL)::integer,
    (next_pin IS NOT NULL AND next_words IS NULL)::integer
      -(previous_pin IS NOT NULL AND previous_words IS NULL)::integer;
END;
$$;

-- A generation starts at sequence zero. A missing page (including a Post
-- default) or erased aggregate cannot be resumed halfway through a selection.
CREATE FUNCTION content.prepare_manuscript_estimate(
  home integer, book uuid, generation uuid, next_sequence bigint, documents uuid[], revisions uuid[]
) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  IF cardinality(documents)>20 OR cardinality(documents)<>cardinality(revisions) THEN
    RAISE EXCEPTION 'Invalid manuscript candidate page' USING ERRCODE='23514';
  END IF;
  IF next_sequence=1 THEN
    INSERT INTO content.hosted_manuscript_candidate (route,catalogue_id,generation_id)
    SELECT home,book,generation FROM content.hosted_catalogue
    WHERE route=home AND catalogue_id=book AND manuscript_id=book AND thread_id IS NULL;
  END IF;
  PERFORM FROM content.hosted_manuscript_candidate
  WHERE route=home AND catalogue_id=book AND generation_id=generation
    AND generation_sequence=next_sequence-1 FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  INSERT INTO content.hosted_manuscript_pin AS p
    (route,catalogue_id,selection_id,document_id,revision_id,uses,restricted,counted)
  SELECT home,book,generation,document_id,revision_id,count(*),false,false
  FROM unnest(documents,revisions) AS pins(document_id,revision_id)
  GROUP BY document_id,revision_id
  ON CONFLICT (route,catalogue_id,selection_id,document_id,revision_id)
  DO UPDATE SET uses=p.uses+excluded.uses;

  -- The authority pass must admit every exact target before activation.
  -- A transient hold on the live release must not be copied into the build.
  UPDATE content.hosted_manuscript_candidate
  SET generation_sequence=next_sequence,canonical_uses=canonical_uses+cardinality(documents),
      chapter_count=chapter_count+delta.chapters,character_count=character_count+delta.characters,
      word_count=word_count+delta.words,missing_character_count=missing_character_count+delta.missing_characters,
      missing_word_count=missing_word_count+delta.missing_words
  FROM (
    SELECT coalesce(sum(d.chapters),0) AS chapters,coalesce(sum(d.characters),0) AS characters,
           coalesce(sum(d.words),0) AS words,coalesce(sum(d.missing_characters),0) AS missing_characters,
           coalesce(sum(d.missing_words),0) AS missing_words
    FROM (SELECT DISTINCT unnest(documents) AS doc) page
    CROSS JOIN LATERAL content.select_manuscript_pin(home,book,generation,page.doc,true) d
  ) delta
  WHERE route=home AND catalogue_id=book AND generation_id=generation;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION content.refresh_hosted_manuscript_count(home integer, book uuid, doc uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  selection uuid;
  eligible boolean;
BEGIN
  SELECT e.selection_id INTO selection FROM content.hosted_manuscript_estimate e
  WHERE e.route=home AND e.catalogue_id=book FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT EXISTS (
    SELECT FROM content.manuscript m
    JOIN content.manuscript_revision h ON (h.route,h.catalogue_id,h.document_id,h.revision_id)
      =(m.route,m.catalogue_id,m.document_id,m.head_revision_id)
    WHERE m.route=home AND m.catalogue_id=book AND m.document_id=doc AND m.visibility='draft'
      AND NOT m.author_erased AND m.availability='available' AND h.availability='available'
      AND NOT EXISTS (SELECT FROM content.manuscript_revision_restriction x
        WHERE x.route=home AND x.revision_id=m.head_revision_id AND x.lifted_at IS NULL)
  ) INTO eligible;
  UPDATE content.hosted_manuscript_estimate
  SET chapter_count=chapter_count+d.chapters,character_count=character_count+d.characters,
      word_count=word_count+d.words,missing_character_count=missing_character_count+d.missing_characters,
      missing_word_count=missing_word_count+d.missing_words
  FROM content.select_manuscript_pin(home,book,selection,doc,eligible) d
  WHERE route=home AND catalogue_id=book AND selection_id=selection;
END;
$$;

CREATE OR REPLACE FUNCTION content.refresh_manuscript_disclosure_count() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  selection uuid;
BEGIN
  IF NEW.document_id=NEW.catalogue_id THEN
    IF NEW.availability='erased' OR NEW.author_erased THEN
      DELETE FROM content.hosted_manuscript_estimate
      WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id;
    END IF;
    RETURN NULL;
  END IF;
  IF TG_TABLE_NAME='manuscript_revision_restriction' THEN
    SELECT selection_id INTO selection FROM content.hosted_manuscript_estimate
    WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id FOR UPDATE;
    IF NOT FOUND THEN RETURN NULL; END IF;
    UPDATE content.hosted_manuscript_pin SET restricted=(NEW.lifted_at IS NULL)
    WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id
      AND selection_id=selection AND document_id=NEW.document_id AND revision_id=NEW.revision_id;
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

-- A point change never creates a partial aggregate after an unsupported
-- publication. Only the exact predecessor can advance the observation.
CREATE OR REPLACE FUNCTION content.advance_manuscript_estimate(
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
  ON CONFLICT (route,catalogue_id,selection_id,document_id,revision_id)
  DO UPDATE SET uses=p.uses+1,restricted=false;
  PERFORM content.refresh_hosted_manuscript_count(home,book,doc);
  IF previous_revision IS NOT NULL THEN
    DELETE FROM content.hosted_manuscript_pin
    WHERE route=home AND catalogue_id=book AND selection_id=selection
      AND document_id=doc AND revision_id=previous_revision AND uses=0;
  END IF;
  RETURN true;
END;
$$;

-- migrate:down
DO $$ BEGIN RAISE EXCEPTION 'Overlapping manuscript selections cannot share one pin'; END; $$;
