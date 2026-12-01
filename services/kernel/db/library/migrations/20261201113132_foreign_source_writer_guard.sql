-- migrate:up
ALTER TABLE library.native_source_fence
  ADD COLUMN identity_writer_guard jsonb,
  ADD CONSTRAINT native_source_fence_identity_writer_guard_check CHECK (
    identity_writer_guard IS NULL OR (
      jsonb_typeof(identity_writer_guard)='object' AND octet_length(identity_writer_guard::text)<=2048
      AND COALESCE(identity_writer_guard->>'proof' ~ '^[0-9a-f]{64}$',false)
      AND COALESCE(identity_writer_guard->>'transactionId' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$',false)
    )
  );

-- These are the same native tuples updated by account and Collection Source writers.
-- A write using an older PostgreSQL snapshot also serializes against guard installation.
CREATE FUNCTION library.guard_native_identity_source_writer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.identity_writer_guard IS NOT NULL THEN
    RAISE EXCEPTION 'library_identity_source_writer_pending' USING ERRCODE='55P03';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER native_identity_source_writer_guard
  BEFORE UPDATE OF route,kind,owner_id,generation,account_id OR DELETE ON library.native_source_fence
  FOR EACH ROW EXECUTE FUNCTION library.guard_native_identity_source_writer();

-- migrate:down
-- An outstanding receipt cannot be invalidated by removing its writer gate.
ALTER TABLE library.native_source_fence
  ADD CONSTRAINT native_source_fence_identity_writer_guard_down_guard CHECK (identity_writer_guard IS NULL);
DROP TRIGGER native_identity_source_writer_guard ON library.native_source_fence;
DROP FUNCTION library.guard_native_identity_source_writer();
ALTER TABLE library.native_source_fence DROP COLUMN identity_writer_guard;
