-- migrate:up
-- The container is the book. A Post claim would send erasure and disclosure to the wrong owner.
ALTER TABLE content.media
  DROP CONSTRAINT media_purpose_check,
  ADD CONSTRAINT media_purpose_check CHECK (purpose IN (
    'post-image', 'cover', 'avatar', 'realm-icon', 'realm-banner', 'knowledge-image',
    'zone-avatar', 'zone-header-artwork', 'manuscript-image'
  )),
  ADD COLUMN claimed_document_id uuid,
  ADD CONSTRAINT media_manuscript_claim_check CHECK (
    CASE WHEN purpose = 'manuscript-image' THEN
      source_url IS NULL AND credit IS NULL AND provenance IS NULL
      AND claimed_item_id IS NULL AND claimed_realm_id IS NULL
      AND (claimed_at IS NULL) = (claimed_document_id IS NULL)
      AND route = get_byte(uuid_send(uploader_id), 10) * 256 + get_byte(uuid_send(uploader_id), 11)
    ELSE claimed_document_id IS NULL END
  ),
  ADD CONSTRAINT media_manuscript_claim_fk FOREIGN KEY (route, container_id, claimed_document_id)
    REFERENCES content.manuscript (route, catalogue_id, document_id);

CREATE INDEX media_manuscript_erasure ON content.media (route, container_id, claimed_document_id, media_id)
  WHERE purpose = 'manuscript-image' AND NOT erased;

CREATE FUNCTION content.guard_manuscript_media() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.purpose = 'manuscript-image' AND OLD.claimed_at IS NOT NULL THEN
      RAISE EXCEPTION 'Manuscript claims are permanent' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF (OLD.purpose = 'manuscript-image' OR NEW.purpose = 'manuscript-image') AND (
    ROW(NEW.route, NEW.media_id, NEW.container_id, NEW.uploader_id, NEW.purpose)
      IS DISTINCT FROM ROW(OLD.route, OLD.media_id, OLD.container_id, OLD.uploader_id, OLD.purpose)
    OR (OLD.claimed_at IS NOT NULL AND ROW(NEW.claimed_at, NEW.claimed_document_id)
      IS DISTINCT FROM ROW(OLD.claimed_at, OLD.claimed_document_id))
  ) THEN
    RAISE EXCEPTION 'Manuscript media cannot be reassigned' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER media_manuscript_guard BEFORE DELETE OR UPDATE ON content.media
  FOR EACH ROW EXECUTE FUNCTION content.guard_manuscript_media();

-- migrate:down
-- Forward only. A claimed manuscript illustration retains its book and document through erasure.
