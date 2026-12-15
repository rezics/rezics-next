-- migrate:up
-- Never turn an erased import into an apparent native revision. This marker
-- retains neither the source identity nor the user who supplied it.
ALTER TABLE semantic.revision
  ADD COLUMN source_unavailable boolean NOT NULL DEFAULT false;

CREATE FUNCTION semantic.retain_revision_source_loss() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'Revision source loss cannot be supplied' USING ERRCODE = '23514';
  END IF;
  IF NEW.source_unavailable IS DISTINCT FROM OLD.source_unavailable THEN
    RAISE EXCEPTION 'Revision source loss is immutable' USING ERRCODE = '23514';
  END IF;
  -- An agent self-reference is native attribution. An unrecognized source
  -- that loses its payload cannot prove the same origin.
  IF OLD.source->>'subject' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND OLD.source = jsonb_build_object('kind','agent','subject',OLD.source->>'subject')
  THEN RETURN NEW; END IF;
  NEW.source_unavailable := true;
  RETURN NEW;
END;
$$;

CREATE TRIGGER revision_source_insert
BEFORE INSERT ON semantic.revision FOR EACH ROW
WHEN (NEW.source_unavailable)
EXECUTE FUNCTION semantic.retain_revision_source_loss();

-- The alphabetically earlier revision_immutable trigger validates the exact
-- authorized cleanup and rejects any caller-supplied change to this bit.
CREATE TRIGGER revision_source_loss
BEFORE UPDATE OF source ON semantic.revision FOR EACH ROW
WHEN (NULLIF(OLD.source, 'null'::jsonb) IS NOT NULL AND NULLIF(NEW.source, 'null'::jsonb) IS NULL)
EXECUTE FUNCTION semantic.retain_revision_source_loss();

-- migrate:down
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM semantic.revision WHERE source_unavailable) THEN
    RAISE EXCEPTION 'Cannot discard minimized revision origins';
  END IF;
END;
$$;
DROP TRIGGER revision_source_loss ON semantic.revision;
DROP TRIGGER revision_source_insert ON semantic.revision;
DROP FUNCTION semantic.retain_revision_source_loss();
ALTER TABLE semantic.revision DROP COLUMN source_unavailable;
