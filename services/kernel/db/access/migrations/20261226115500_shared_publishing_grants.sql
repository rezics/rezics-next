-- migrate:up
-- A scoped assignment cannot authenticate a general requested_by bearer.
ALTER TABLE access.principal_assignment
  ADD COLUMN publishing_place_id uuid,
  ADD COLUMN publishing_thread_id uuid,
  ADD COLUMN publishing_actions text[],
  ADD COLUMN publishing_role text,
  ADD COLUMN principal_version bigint,
  ADD COLUMN recipient_version bigint,
  ADD COLUMN pairing_digest bytea,
  ADD COLUMN claimed_at timestamptz,
  ADD CONSTRAINT publishing_scope CHECK (
    CASE WHEN publishing_place_id IS NULL THEN
      publishing_thread_id IS NULL AND publishing_actions IS NULL AND publishing_role IS NULL
      AND principal_version IS NULL AND recipient_version IS NULL AND pairing_digest IS NULL AND claimed_at IS NULL
    ELSE
      creator_principal_id IS NOT NULL AND principal_id <> assigned_actor_id
      AND NOT lower_inf(issued_valid) AND NOT upper_inf(issued_valid)
      AND upper(issued_valid) <= lower(issued_valid) + interval '366 days'
      AND publishing_actions IS NOT NULL
      AND publishing_actions IN (ARRAY['post:create'], ARRAY['thread:create'], ARRAY['post:create','thread:create'])
      AND (publishing_thread_id IS NULL OR publishing_actions = ARRAY['post:create'])
      AND principal_version IS NOT NULL AND recipient_version IS NOT NULL
      AND (publishing_role IS NULL OR publishing_role IN ('member', 'owner'))
      AND (pairing_digest IS NULL OR (publishing_role IS NULL AND octet_length(pairing_digest) = 32))
      AND (claimed_at IS NULL OR (pairing_digest IS NOT NULL AND issued_valid @> claimed_at
            AND claimed_at < lower(issued_valid) + interval '15 minutes'))
    END
  );

CREATE INDEX publishing_grants_by_principal ON access.principal_assignment (route, principal_id, request_id)
  WHERE publishing_place_id IS NOT NULL;

CREATE FUNCTION access.guard_publishing_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.claimed_at IS NOT NULL THEN
      RAISE EXCEPTION 'Cannot create a pre-claimed assignment' USING ERRCODE = '23514';
    END IF;
  ELSIF ROW(NEW.publishing_place_id, NEW.publishing_thread_id, NEW.publishing_actions, NEW.publishing_role,
            NEW.principal_version, NEW.recipient_version, NEW.pairing_digest) IS DISTINCT FROM
        ROW(OLD.publishing_place_id, OLD.publishing_thread_id, OLD.publishing_actions, OLD.publishing_role,
            OLD.principal_version, OLD.recipient_version, OLD.pairing_digest)
    OR (NEW.claimed_at IS DISTINCT FROM OLD.claimed_at AND
        (OLD.claimed_at IS NOT NULL OR NEW.revoked_at IS NOT NULL OR NEW.pairing_digest IS NULL)) THEN
    RAISE EXCEPTION 'A publishing assignment can only be claimed once or revoked' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER publishing_scope BEFORE INSERT OR UPDATE ON access.principal_assignment
  FOR EACH ROW EXECUTE FUNCTION access.guard_publishing_scope();

-- migrate:down
-- Never broaden a scoped grant by dropping its restrictions.
DELETE FROM access.principal_assignment WHERE publishing_place_id IS NOT NULL;
DROP TRIGGER publishing_scope ON access.principal_assignment;
DROP FUNCTION access.guard_publishing_scope();
DROP INDEX access.publishing_grants_by_principal;
ALTER TABLE access.principal_assignment DROP CONSTRAINT publishing_scope,
  DROP COLUMN publishing_place_id, DROP COLUMN publishing_thread_id, DROP COLUMN publishing_actions,
  DROP COLUMN publishing_role, DROP COLUMN principal_version, DROP COLUMN recipient_version,
  DROP COLUMN pairing_digest, DROP COLUMN claimed_at;
