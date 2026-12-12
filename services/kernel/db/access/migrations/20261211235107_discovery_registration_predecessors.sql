-- migrate:up
-- Only an uninterrupted new identity can supplement a settled mixed search.
-- The witness lives and expires on its own native row. No separate identity log.
ALTER TABLE access.account ADD COLUMN discovery_registration_parent bigint, ADD COLUMN discovery_registration_writes integer;
ALTER TABLE access.handle_claim ADD COLUMN discovery_registration_parent bigint, ADD COLUMN discovery_registration_writes integer;

CREATE INDEX account_discovery_registration_head ON access.account ((route >> 4), discovery_revision)
  WHERE discovery_registration_parent IS NOT NULL;
CREATE INDEX handle_claim_discovery_registration_head ON access.handle_claim ((route >> 4), discovery_revision)
  WHERE discovery_registration_parent IS NOT NULL;

CREATE OR REPLACE FUNCTION access.account_discovery_before() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE p integer; predecessor bigint;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.route, NEW.account_id) IS DISTINCT FROM (OLD.route, OLD.account_id) THEN
    RAISE EXCEPTION 'Account discovery source keys are immutable';
  END IF;
  p := CASE WHEN TG_OP = 'DELETE' THEN OLD.route >> 4 ELSE NEW.route >> 4 END;
  -- Retain the original native owner while the same-home Source obligation commits.
  PERFORM 1 FROM core.partition WHERE partition_no=p AND write_state='active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account public-filter owner is unavailable'; END IF;
  -- Serialize allocation with the native head; a late commit must advance it too.
  SELECT revision INTO predecessor FROM access.account_discovery_population WHERE partition_no = p FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account discovery census is not installed'; END IF;
  -- Same local lock order as retained enrollment: Account head, then Source head.
  PERFORM 1 FROM semantic.public_filter_privacy_head WHERE partition_no=p FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account public-filter Source head is missing'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  -- A different intervening writer breaks the contiguous registration interval.
  -- Never start one from an update, including a reclaimed handle.
  NEW.discovery_registration_parent := CASE
    WHEN TG_OP='INSERT' AND NEW.state='pending' THEN predecessor
    WHEN TG_OP='UPDATE' AND OLD.discovery_revision=predecessor
      AND OLD.handle IS NOT DISTINCT FROM NEW.handle AND NOT OLD.authn_fenced AND NOT NEW.authn_fenced
      AND OLD.state IN ('pending','active') AND NEW.state IN ('pending','active') THEN OLD.discovery_registration_parent
    ELSE NULL END;
  -- AFTER triggers can see several writes from one statement. Closing over the
  -- exact native enqueue delta also excludes any other row in that statement.
  NEW.discovery_registration_writes := CASE
    WHEN NEW.discovery_registration_parent IS NULL THEN NULL
    WHEN TG_OP='INSERT' THEN 1 ELSE OLD.discovery_registration_writes+1 END;
  NEW.discovery_revision := nextval('access.account_discovery_revision');
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION access.account_discovery_claim_before() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE p integer; predecessor bigint;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.route, NEW.normalized_handle) IS DISTINCT FROM (OLD.route, OLD.normalized_handle) THEN
    RAISE EXCEPTION 'Account discovery claim keys are immutable';
  END IF;
  p := CASE WHEN TG_OP = 'DELETE' THEN OLD.route >> 4 ELSE NEW.route >> 4 END;
  -- Retain the original native owner while the same-home Source obligation commits.
  PERFORM 1 FROM core.partition WHERE partition_no=p AND write_state='active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account public-filter owner is unavailable'; END IF;
  SELECT claim_revision INTO predecessor FROM access.account_discovery_population WHERE partition_no = p FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account discovery census is not installed'; END IF;
  -- Same local lock order as retained enrollment: Account head, then Source head.
  PERFORM 1 FROM semantic.public_filter_privacy_head WHERE partition_no=p FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account public-filter Source head is missing'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  -- A different intervening writer breaks the contiguous registration interval.
  -- Never start one from an update, including a reclaimed handle.
  NEW.discovery_registration_parent := CASE
    WHEN TG_OP='INSERT' AND NEW.state='pending' THEN predecessor
    WHEN TG_OP='UPDATE' AND OLD.discovery_revision=predecessor
      AND NEW.account_id IS NOT NULL AND OLD.account_id=NEW.account_id
      AND OLD.state='pending' AND NEW.state='active' THEN OLD.discovery_registration_parent
    ELSE NULL END;
  -- AFTER triggers can see several writes from one statement. Closing over the
  -- exact native enqueue delta also excludes any other row in that statement.
  NEW.discovery_registration_writes := CASE
    WHEN NEW.discovery_registration_parent IS NULL THEN NULL
    WHEN TG_OP='INSERT' THEN 1 ELSE OLD.discovery_registration_writes+1 END;
  NEW.discovery_revision := nextval('access.account_discovery_revision');
  RETURN NEW;
END $$;

-- migrate:down
CREATE OR REPLACE FUNCTION access.account_discovery_before() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE p integer;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.route, NEW.account_id) IS DISTINCT FROM (OLD.route, OLD.account_id) THEN
    RAISE EXCEPTION 'Account discovery source keys are immutable';
  END IF;
  p := CASE WHEN TG_OP = 'DELETE' THEN OLD.route >> 4 ELSE NEW.route >> 4 END;
  -- Retain the original native owner while the same-home Source obligation commits.
  PERFORM 1 FROM core.partition WHERE partition_no=p AND write_state='active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account public-filter owner is unavailable'; END IF;
  -- Serialize allocation with the native head; a late commit must advance it too.
  PERFORM 1 FROM access.account_discovery_population WHERE partition_no = p FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account discovery census is not installed'; END IF;
  -- Same local lock order as retained enrollment: Account head, then Source head.
  PERFORM 1 FROM semantic.public_filter_privacy_head WHERE partition_no=p FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account public-filter Source head is missing'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  NEW.discovery_revision := nextval('access.account_discovery_revision');
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION access.account_discovery_claim_before() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE p integer;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.route, NEW.normalized_handle) IS DISTINCT FROM (OLD.route, OLD.normalized_handle) THEN
    RAISE EXCEPTION 'Account discovery claim keys are immutable';
  END IF;
  p := CASE WHEN TG_OP = 'DELETE' THEN OLD.route >> 4 ELSE NEW.route >> 4 END;
  -- Retain the original native owner while the same-home Source obligation commits.
  PERFORM 1 FROM core.partition WHERE partition_no=p AND write_state='active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account public-filter owner is unavailable'; END IF;
  PERFORM 1 FROM access.account_discovery_population WHERE partition_no = p FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account discovery census is not installed'; END IF;
  -- Same local lock order as retained enrollment: Account head, then Source head.
  PERFORM 1 FROM semantic.public_filter_privacy_head WHERE partition_no=p FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account public-filter Source head is missing'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  NEW.discovery_revision := nextval('access.account_discovery_revision');
  RETURN NEW;
END $$;

DROP INDEX access.handle_claim_discovery_registration_head;
DROP INDEX access.account_discovery_registration_head;
ALTER TABLE access.handle_claim DROP COLUMN discovery_registration_parent, DROP COLUMN discovery_registration_writes;
ALTER TABLE access.account DROP COLUMN discovery_registration_parent, DROP COLUMN discovery_registration_writes;
