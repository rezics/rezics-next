-- migrate:up
ALTER TABLE community.realm_revision ADD COLUMN reading_schedule jsonb
  CONSTRAINT realm_revision_reading_schedule_check CHECK (
    reading_schedule IS NULL OR
    CASE WHEN jsonb_typeof(reading_schedule) = 'array' THEN jsonb_array_length(reading_schedule) <= 12 ELSE false END
  );

CREATE FUNCTION community.inherit_realm_reading_schedule() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  SELECT revision.reading_schedule INTO NEW.reading_schedule
  FROM community.realm_revision AS revision
  WHERE revision.route = NEW.route AND revision.realm_id = NEW.realm_id AND revision.revision_id = NEW.predecessor;
  RETURN NEW;
END;
$$;

CREATE TRIGGER realm_revision_reading_schedule BEFORE INSERT ON community.realm_revision
FOR EACH ROW
WHEN (NEW.predecessor IS NOT NULL AND NEW.reading_schedule IS NULL)
EXECUTE FUNCTION community.inherit_realm_reading_schedule();

-- migrate:down
-- Forward only: meeting selections are part of the immutable Realm revision.
