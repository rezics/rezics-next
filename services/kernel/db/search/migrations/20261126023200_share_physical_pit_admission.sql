-- migrate:up
-- Borrowers register independent observations. Their shared locks exclude the last-owner
-- close until every admitted reference and successor locator has committed or rolled back.
CREATE OR REPLACE FUNCTION search.attach_physical_pit(reader text, native_locator text, cut text, expires bigint, created boolean) RETURNS text
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF cut IS NULL THEN RETURN NULL; END IF;
  IF created THEN
    INSERT INTO search.public_filter_physical_pit(id,locator,witness,expires_at)
    VALUES(reader,native_locator,cut,expires);
  ELSE
    PERFORM FROM search.public_filter_physical_pit p
    WHERE p.id=reader AND p.locator=native_locator AND p.witness=cut AND NOT p.closing
      AND p.expires_at>=expires FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Physical PIT is no longer available'; END IF;
  END IF;
  RETURN reader;
END
$$;
CREATE OR REPLACE FUNCTION search.record_physical_pit_locator() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.physical IS NULL THEN
    SELECT p.physical INTO NEW.physical FROM search.public_filter_pit p
    WHERE (p.partition_no,p.observation)=(NEW.partition_no,NEW.observation) AND p.physical IS NOT NULL LIMIT 1;
  END IF;
  IF NEW.physical IS NOT NULL THEN
    PERFORM FROM search.public_filter_physical_pit WHERE id=NEW.physical AND NOT closing FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Physical PIT is closing'; END IF;
    INSERT INTO search.public_filter_physical_pit_locator(physical,id,locator) VALUES(NEW.physical,NEW.id,NEW.locator)
      ON CONFLICT (physical,id) DO NOTHING;
  END IF;
  RETURN NEW;
END
$$;

-- migrate:down
CREATE OR REPLACE FUNCTION search.attach_physical_pit(reader text, native_locator text, cut text, expires bigint, created boolean) RETURNS text
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF cut IS NULL THEN RETURN NULL; END IF;
  IF created THEN
    INSERT INTO search.public_filter_physical_pit(id,locator,witness,expires_at)
    VALUES(reader,native_locator,cut,expires);
  ELSE
    PERFORM FROM search.public_filter_physical_pit p
    WHERE p.id=reader AND p.locator=native_locator AND p.witness=cut AND NOT p.closing
      AND p.expires_at>=expires FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Physical PIT is no longer available'; END IF;
  END IF;
  RETURN reader;
END
$$;
CREATE OR REPLACE FUNCTION search.record_physical_pit_locator() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.physical IS NULL THEN
    SELECT p.physical INTO NEW.physical FROM search.public_filter_pit p
    WHERE (p.partition_no,p.observation)=(NEW.partition_no,NEW.observation) AND p.physical IS NOT NULL LIMIT 1;
  END IF;
  IF NEW.physical IS NOT NULL THEN
    PERFORM FROM search.public_filter_physical_pit WHERE id=NEW.physical AND NOT closing FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Physical PIT is closing'; END IF;
    INSERT INTO search.public_filter_physical_pit_locator(physical,id,locator) VALUES(NEW.physical,NEW.id,NEW.locator)
      ON CONFLICT (physical,id) DO NOTHING;
  END IF;
  RETURN NEW;
END
$$;
