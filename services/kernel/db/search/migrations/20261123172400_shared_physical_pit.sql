-- migrate:up
CREATE TABLE search.public_filter_physical_pit (
  id text COLLATE "C" PRIMARY KEY,
  locator text NOT NULL CHECK (octet_length(locator) BETWEEN 1 AND 65536),
  witness text COLLATE "C" NOT NULL,
  expires_at bigint NOT NULL,
  closing boolean NOT NULL DEFAULT false
);
CREATE INDEX public_filter_physical_pit_current ON search.public_filter_physical_pit(witness,expires_at DESC) WHERE NOT closing;
CREATE TABLE search.public_filter_physical_pit_locator (
  physical text COLLATE "C" NOT NULL REFERENCES search.public_filter_physical_pit(id),
  id text COLLATE "C" NOT NULL,
  locator text NOT NULL CHECK (octet_length(locator) BETWEEN 1 AND 65536),
  PRIMARY KEY (physical,id)
);
ALTER TABLE search.public_filter_pit ADD COLUMN physical text COLLATE "C";
CREATE INDEX public_filter_pit_physical_owner ON search.public_filter_pit(physical,partition_no,observation,id)
  WHERE physical IS NOT NULL AND state='owned';

-- Joining and final release serialize on the physical reader. A lookup alone never grants a reference.
CREATE FUNCTION search.attach_physical_pit(reader text,native_locator text,cut text,expires bigint,created boolean)
RETURNS text LANGUAGE plpgsql AS $$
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

-- A successor is another locator for the same physical reader. Keep it inventoried even after the
-- particular observation that received it has closed. Legacy dedicated readers have no physical key.
CREATE FUNCTION search.record_physical_pit_locator() RETURNS trigger LANGUAGE plpgsql AS $$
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
CREATE TRIGGER record_physical_pit_locator BEFORE INSERT ON search.public_filter_pit
  FOR EACH ROW EXECUTE FUNCTION search.record_physical_pit_locator();

-- The last logical owner keeps its durable locator until every physical deletion receipt is confirmed.
-- A retry of an already-detached owner has no authority over the surviving reader.
CREATE FUNCTION search.release_physical_pit(reader text,home integer,obs text,pit text)
RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  PERFORM FROM search.public_filter_physical_pit WHERE id=reader FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM FROM search.public_filter_pit p WHERE (p.partition_no,p.observation,p.id,p.physical,p.state)=(home,obs,pit,reader,'owned');
  IF NOT FOUND THEN RETURN false; END IF;
  IF EXISTS (SELECT FROM search.public_filter_pit p WHERE p.physical=reader AND p.state='owned'
       AND (p.partition_no,p.observation,p.id)<>(home,obs,pit) LIMIT 1) THEN
    UPDATE search.public_filter_pit SET state='released' WHERE (partition_no,observation,id)=(home,obs,pit);
    RETURN false;
  END IF;
  UPDATE search.public_filter_physical_pit SET closing=true WHERE id=reader;
  RETURN true;
END
$$;

CREATE FUNCTION search.confirm_physical_pit(reader text,home integer,obs text,pit text,receipts text[])
RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  PERFORM FROM search.public_filter_physical_pit WHERE id=reader AND closing FOR UPDATE;
  IF NOT FOUND THEN RETURN NOT EXISTS(SELECT FROM search.public_filter_physical_pit WHERE id=reader); END IF;
  DELETE FROM search.public_filter_physical_pit_locator WHERE physical=reader AND id=ANY(receipts);
  IF EXISTS(SELECT FROM search.public_filter_physical_pit_locator WHERE physical=reader LIMIT 1) THEN RETURN false; END IF;
  UPDATE search.public_filter_pit SET state='released' WHERE (partition_no,observation,id,physical)=(home,obs,pit,reader);
  DELETE FROM search.public_filter_physical_pit WHERE id=reader;
  RETURN true;
END
$$;

-- migrate:down
DROP FUNCTION search.confirm_physical_pit(text,integer,text,text,text[]);
DROP TRIGGER record_physical_pit_locator ON search.public_filter_pit;
DROP FUNCTION search.record_physical_pit_locator();
DROP FUNCTION search.release_physical_pit(text,integer,text,text);
DROP FUNCTION search.attach_physical_pit(text,text,text,bigint,boolean);
ALTER TABLE search.public_filter_pit DROP COLUMN physical;
DROP TABLE search.public_filter_physical_pit_locator;
DROP TABLE search.public_filter_physical_pit;
