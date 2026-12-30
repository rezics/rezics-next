-- migrate:up
-- The opening remains the original author's document. Only its title can carry
-- a second contributor. Empty titles are terminal private redactions.
ALTER TABLE content.manuscript_revision
  ADD COLUMN title_editor_id uuid,
  ADD COLUMN byline_claim_id uuid,
  ADD COLUMN byline_subject_id uuid,
  ADD COLUMN byline_label text,
  ADD CONSTRAINT manuscript_byline_check CHECK (
    (byline_claim_id IS NULL AND byline_subject_id IS NULL AND byline_label IS NULL)
    OR (catalogue_id=document_id AND availability='available' AND byline_claim_id IS NOT NULL
      AND byline_subject_id IS NOT NULL AND byline_label IS NOT NULL
      AND char_length(byline_label) BETWEEN 1 AND 256 AND btrim(byline_label)<>'')
  ),
  DROP CONSTRAINT manuscript_revision_title_check,
  ADD CONSTRAINT manuscript_revision_title_check CHECK (
    (char_length(title) BETWEEN 1 AND 256 AND btrim(title)<>'') OR
    (catalogue_id=document_id AND title='' AND title_editor_id IS NULL)
  ),
  ADD CONSTRAINT manuscript_title_editor_check CHECK (
    title_editor_id IS NULL OR (catalogue_id=document_id AND availability='available')
  );
CREATE INDEX manuscript_title_editor ON content.manuscript_revision
  (route,catalogue_id,title_editor_id,revision_id) WHERE title_editor_id IS NOT NULL;

-- Only the currently released and unrestricted opening may retain a title
-- without its contributor. No private history becomes a second public copy.
CREATE FUNCTION content.retain_manuscript_title(p_route integer,p_catalogue uuid,p_revision uuid)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT FROM content.manuscript m
    JOIN content.hosted_catalogue c ON c.route=m.route AND c.catalogue_id=m.catalogue_id
      AND c.manuscript_id=m.document_id AND c.thread_id IS NULL
    JOIN access.account author ON author.route=m.route AND author.account_id=m.author_account_id
    WHERE m.route=p_route AND m.catalogue_id=p_catalogue AND m.document_id=p_catalogue
      AND m.published_revision_id=p_revision AND m.visibility='published'
      AND m.availability='available' AND NOT m.author_erased
      AND author.state='active' AND NOT author.authn_fenced
      AND NOT EXISTS (SELECT FROM content.erasure_fence f
        WHERE f.route=p_route AND f.account_id=m.author_account_id AND f.closed_at IS NOT NULL)
      AND NOT EXISTS (SELECT FROM content.manuscript_revision_restriction h
        WHERE h.route=p_route AND h.revision_id=p_revision AND h.lifted_at IS NULL)
  )
$$;

-- Author and editor can have distinct homes. Check the exact contributing
-- account separately, never infer absence from an unavailable home.
CREATE FUNCTION content.manuscript_title_terminal(p_route integer,p_editor uuid)
RETURNS boolean LANGUAGE plpgsql STABLE STRICT AS $$
DECLARE editor_route integer := get_byte(uuid_send(p_editor),10)*256 + get_byte(uuid_send(p_editor),11);
        terminal boolean;
BEGIN
  IF NOT EXISTS (
    SELECT FROM core.partition a,core.partition b
    WHERE a.partition_no=p_route/16 AND b.partition_no=editor_route/16
      AND a.node COLLATE "C"=b.node COLLATE "C" AND a.write_state='active' AND b.write_state='active'
      AND a.moved_to IS NULL AND b.moved_to IS NULL
  ) THEN
    RAISE EXCEPTION 'Manuscript title home unavailable' USING ERRCODE='40001';
  END IF;
  SELECT state='deleted' AND authn_fenced INTO terminal
    FROM access.account WHERE route=editor_route AND account_id=p_editor AND kind='actor';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Missing manuscript title contributor' USING ERRCODE='40001';
  END IF;
  RETURN terminal;
END;
$$;

CREATE FUNCTION content.manuscript_title_value(p_route integer,p_catalogue uuid,p_revision uuid,p_title text,p_editor uuid)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN p_editor IS NULL OR NOT content.manuscript_title_terminal(p_route,p_editor)
    OR content.retain_manuscript_title(p_route,p_catalogue,p_revision) THEN p_title ELSE '' END
$$;

CREATE OR REPLACE FUNCTION content.guard_manuscript_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' AND NEW.availability='available' THEN
    SELECT d.security_revision INTO NEW.base_security_revision
      FROM content.manuscript d JOIN content.manuscript o USING (route,catalogue_id)
     WHERE d.route=NEW.route AND d.catalogue_id=NEW.catalogue_id AND d.document_id=NEW.document_id
       AND o.document_id=NEW.catalogue_id AND d.availability='available' AND o.availability='available'
       AND NOT d.author_erased AND NOT o.author_erased AND 'taken_down' NOT IN (d.visibility,o.visibility)
       AND (NEW.title<>'' OR (d.document_id=d.catalogue_id AND EXISTS (
         SELECT FROM content.manuscript_revision h
         WHERE h.route=d.route AND h.catalogue_id=d.catalogue_id AND h.document_id=d.document_id
           AND h.revision_id=d.head_revision_id AND h.availability='available'
           AND (h.title='' OR content.manuscript_title_terminal(h.route,h.title_editor_id))
       )))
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
                   AND d.author_erased AND d.availability='erased') THEN
    NEW.title_editor_id := NULL;
    NEW.byline_claim_id := NULL;
    NEW.byline_subject_id := NULL;
    NEW.byline_label := NULL;
    RETURN NEW;
  ELSIF TG_OP='UPDATE' AND OLD.title_editor_id IS NOT NULL AND NEW.title_editor_id IS NULL
    AND OLD.availability='available' AND NEW.availability='available'
    AND ROW(NEW.route,NEW.catalogue_id,NEW.document_id,NEW.revision_id,NEW.base_security_revision,
            NEW.body,NEW.body_sha256,NEW.licence,NEW.subject_ids,NEW.media_ids,
            NEW.byline_claim_id,NEW.byline_subject_id,NEW.byline_label,
            NEW.recorded_transaction_id,NEW.recorded_at)
        IS NOT DISTINCT FROM
        ROW(OLD.route,OLD.catalogue_id,OLD.document_id,OLD.revision_id,OLD.base_security_revision,
            OLD.body,OLD.body_sha256,OLD.licence,OLD.subject_ids,OLD.media_ids,
            OLD.byline_claim_id,OLD.byline_subject_id,OLD.byline_label,
            OLD.recorded_transaction_id,OLD.recorded_at)
    AND content.manuscript_title_terminal(OLD.route,OLD.title_editor_id)
    AND EXISTS (
      SELECT FROM access.erasure e JOIN content.erasure_fence f USING(route,account_id)
      WHERE e.route=get_byte(uuid_send(OLD.title_editor_id),10)*256+get_byte(uuid_send(OLD.title_editor_id),11)
        AND e.account_id=OLD.title_editor_id AND f.closed_at IS NOT NULL
    )
    AND NEW.title=(CASE WHEN content.retain_manuscript_title(OLD.route,OLD.catalogue_id,OLD.revision_id)
                       THEN OLD.title ELSE '' END) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'A manuscript revision is immutable until explicit erasure' USING ERRCODE='23514';
END;
$$;

CREATE OR REPLACE FUNCTION content.guard_manuscript() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    RAISE EXCEPTION 'Manuscript identity survives erasure' USING ERRCODE='23514';
  END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.visibility<>'draft' OR NEW.availability<>'available' OR NEW.author_erased
       OR NEW.published_revision_id IS NOT NULL OR NEW.copy_source_revision_id IS NOT NULL THEN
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
     OR NEW.copy_source_revision_id IS DISTINCT FROM OLD.copy_source_revision_id
     OR NEW.security_revision<OLD.security_revision
     OR (NEW.security_revision=OLD.security_revision AND
         ROW(NEW.head_revision_id,NEW.visibility,NEW.availability,NEW.author_erased)
         IS DISTINCT FROM ROW(OLD.head_revision_id,OLD.visibility,OLD.availability,OLD.author_erased)) THEN
    RAISE EXCEPTION 'Manuscript identity is fixed and changes require a new security revision' USING ERRCODE='23514';
  END IF;
  IF (OLD.author_erased AND NEW.availability<>'erased')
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

  -- Moderation keeps the author's public selection across a takedown. Only
  -- an explicit decision can replace it, with a fresh copy of the observed head.
  IF NEW.published_revision_id IS DISTINCT FROM OLD.published_revision_id THEN
    IF 'taken_down' IN (OLD.visibility,NEW.visibility)
       OR NEW.head_revision_id=OLD.head_revision_id
       OR (NEW.visibility='published' AND NEW.published_revision_id<>NEW.head_revision_id)
       OR NOT EXISTS (
         SELECT FROM content.manuscript_revision a JOIN content.manuscript_revision b
           USING (route,catalogue_id,document_id)
          WHERE a.route=OLD.route AND a.catalogue_id=OLD.catalogue_id AND a.document_id=OLD.document_id
            AND a.revision_id=OLD.head_revision_id AND b.revision_id=NEW.head_revision_id
            AND a.availability='available' AND b.availability='available'
            AND ROW(a.body_sha256,a.licence,a.subject_ids,a.media_ids,a.byline_claim_id,a.byline_subject_id,a.byline_label)
                IS NOT DISTINCT FROM ROW(b.body_sha256,b.licence,b.subject_ids,b.media_ids,b.byline_claim_id,b.byline_subject_id,b.byline_label)
            AND ((a.title=b.title AND a.title_editor_id IS NOT DISTINCT FROM b.title_editor_id
                    AND (b.title<>'' OR NEW.visibility='draft'))
              OR (NEW.visibility='draft' AND b.title='' AND b.title_editor_id IS NULL
                  AND content.manuscript_title_terminal(a.route,a.title_editor_id)))
       ) THEN
      RAISE EXCEPTION 'Opening publication requires a fresh copy of the reviewed draft' USING ERRCODE='23514';
    END IF;
  END IF;
  IF NEW.head_revision_id<>OLD.head_revision_id AND NEW.document_id=NEW.catalogue_id THEN
    NEW.copy_source_revision_id := NULL;
    IF NEW.published_revision_id IS DISTINCT FROM NEW.head_revision_id THEN
      -- Keep the source of an unchanged draft across repeated saves and
      -- withdrawal. Returning to the public text is a discard, even when
      -- the intervening edit changed only the title or Subject references.
      SELECT a.revision_id INTO NEW.copy_source_revision_id
        FROM content.manuscript_revision a JOIN content.manuscript_revision b
          USING (route,catalogue_id,document_id)
       WHERE a.route=OLD.route AND a.catalogue_id=OLD.catalogue_id AND a.document_id=OLD.document_id
         AND a.revision_id IN (OLD.published_revision_id,OLD.copy_source_revision_id,OLD.head_revision_id)
         AND b.revision_id=NEW.head_revision_id
         AND ROW(a.title,a.body_sha256,a.licence,a.subject_ids,a.media_ids,a.byline_claim_id,a.byline_subject_id,a.byline_label)
             IS NOT DISTINCT FROM ROW(b.title,b.body_sha256,b.licence,b.subject_ids,b.media_ids,b.byline_claim_id,b.byline_subject_id,b.byline_label)
       ORDER BY (a.revision_id IS NOT DISTINCT FROM OLD.published_revision_id) DESC,
                (a.revision_id IS NOT DISTINCT FROM OLD.copy_source_revision_id) DESC
       LIMIT 1;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- migrate:down
DO $$ BEGIN RAISE EXCEPTION 'Manuscript title origin cannot be discarded'; END; $$;
