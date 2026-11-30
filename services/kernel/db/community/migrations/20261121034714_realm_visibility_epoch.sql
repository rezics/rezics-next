-- migrate:up
CREATE TABLE community.realm_visibility_epoch (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  epoch uuid NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO community.realm_visibility_epoch DEFAULT VALUES;

CREATE FUNCTION community.rotate_realm_visibility_epoch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE community.realm_visibility_epoch SET epoch=gen_random_uuid() WHERE singleton;
  RETURN NULL;
END;
$$;

-- A newly visible or concealed parent can change a previously skipped directory position.
CREATE TRIGGER realm_visibility_epoch_realm
AFTER INSERT OR DELETE OR UPDATE OF route,realm_id,space_id,context_id,state,visibility,head_revision_id,lifecycle_version
OR TRUNCATE ON community.realm
FOR EACH STATEMENT EXECUTE FUNCTION community.rotate_realm_visibility_epoch();

CREATE TRIGGER realm_visibility_epoch_space
AFTER INSERT OR DELETE OR UPDATE OF route,space_id,state,head_revision_id,lifecycle_version
OR TRUNCATE ON community.space
FOR EACH STATEMENT EXECUTE FUNCTION community.rotate_realm_visibility_epoch();

-- migrate:down
DROP TRIGGER realm_visibility_epoch_space ON community.space;
DROP TRIGGER realm_visibility_epoch_realm ON community.realm;
DROP FUNCTION community.rotate_realm_visibility_epoch();
DROP TABLE community.realm_visibility_epoch;
