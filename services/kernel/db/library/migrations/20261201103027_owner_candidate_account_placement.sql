-- migrate:up
ALTER TABLE library.owner_identity_candidate_support
  DROP CONSTRAINT owner_identity_candidate_support_check1,
  ADD CONSTRAINT owner_identity_candidate_support_canonical_placement CHECK (
    partition_no = (((get_byte(uuid_send(canonical_id), 10) * 256) + get_byte(uuid_send(canonical_id), 11)) >> 4)
    OR (source_id=library.everything_source_id(owner_id)
      AND incarnation=source_id::text || ':everything'
      AND role IN ('entry','label','session','copy'))
  );

ALTER TABLE library.owner_identity_candidate
  DROP CONSTRAINT owner_identity_candidate_check1;

CREATE FUNCTION library.guard_account_placed_identity_candidate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.partition_no <> (((get_byte(uuid_send(NEW.canonical_id), 10) * 256) + get_byte(uuid_send(NEW.canonical_id), 11)) >> 4)
    AND NOT EXISTS (
      SELECT 1 FROM library.owner_identity_candidate_support s
      WHERE (s.partition_no,s.owner_id,s.canonical_id,s.original_id)
         =(NEW.partition_no,NEW.owner_id,NEW.canonical_id,NEW.original_id)
    ) THEN
    RAISE EXCEPTION 'account_placed_identity_candidate_requires_owner_support' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER account_placed_identity_candidate_guard
BEFORE INSERT OR UPDATE ON library.owner_identity_candidate
FOR EACH ROW EXECUTE FUNCTION library.guard_account_placed_identity_candidate();

-- migrate:down
DROP TRIGGER account_placed_identity_candidate_guard ON library.owner_identity_candidate;
DROP FUNCTION library.guard_account_placed_identity_candidate();
ALTER TABLE library.owner_identity_candidate
  ADD CONSTRAINT owner_identity_candidate_check1 CHECK (
    partition_no = (((get_byte(uuid_send(canonical_id), 10) * 256) + get_byte(uuid_send(canonical_id), 11)) >> 4)
  ) NOT VALID;
ALTER TABLE library.owner_identity_candidate_support
  DROP CONSTRAINT owner_identity_candidate_support_canonical_placement,
  ADD CONSTRAINT owner_identity_candidate_support_check1 CHECK (
    partition_no = (((get_byte(uuid_send(canonical_id), 10) * 256) + get_byte(uuid_send(canonical_id), 11)) >> 4)
  ) NOT VALID;
