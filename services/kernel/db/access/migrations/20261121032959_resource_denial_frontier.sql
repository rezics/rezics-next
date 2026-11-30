-- migrate:up
CREATE INDEX resource_denial_subject_start ON access.resource_denial(subject_id,subject_role,action,lower(valid))
WHERE lower(valid) IS NOT NULL;
CREATE INDEX resource_denial_subject_end ON access.resource_denial(subject_id,subject_role,action,upper(valid))
WHERE upper(valid) IS NOT NULL;

CREATE TABLE access.resource_denial_source (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  epoch uuid NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO access.resource_denial_source DEFAULT VALUES;

-- Persist changes without retaining any erased subject identity.
CREATE TABLE access.resource_denial_version (
  route integer PRIMARY KEY CHECK (route BETWEEN 0 AND 65535),
  version bigint NOT NULL
);

CREATE FUNCTION access.record_resource_denial_version() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE old_route integer; new_route integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    old_route := get_byte(uuid_send(OLD.subject_id),10)*256+get_byte(uuid_send(OLD.subject_id),11);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_route := get_byte(uuid_send(NEW.subject_id),10)*256+get_byte(uuid_send(NEW.subject_id),11);
  END IF;
  INSERT INTO access.resource_denial_version(route,version)
  SELECT DISTINCT route,1 FROM unnest(ARRAY[old_route,new_route]) AS bucket(route)
  WHERE route IS NOT NULL ORDER BY route
  ON CONFLICT (route) DO UPDATE SET version=resource_denial_version.version+1;
  RETURN NULL;
END; $$;
CREATE TRIGGER resource_denial_version_writer AFTER INSERT OR UPDATE OR DELETE ON access.resource_denial
FOR EACH ROW EXECUTE FUNCTION access.record_resource_denial_version();

CREATE FUNCTION access.replace_resource_denial_source() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE access.resource_denial_source SET epoch=gen_random_uuid() WHERE singleton;
  DELETE FROM access.resource_denial_version;
  RETURN NULL;
END; $$;
CREATE TRIGGER resource_denial_source_reset AFTER TRUNCATE ON access.resource_denial
FOR EACH STATEMENT EXECUTE FUNCTION access.replace_resource_denial_source();

-- migrate:down
DROP TRIGGER resource_denial_source_reset ON access.resource_denial;
DROP FUNCTION access.replace_resource_denial_source();
DROP TRIGGER resource_denial_version_writer ON access.resource_denial;
DROP FUNCTION access.record_resource_denial_version();
DROP TABLE access.resource_denial_version,access.resource_denial_source;
DROP INDEX access.resource_denial_subject_end,access.resource_denial_subject_start;
