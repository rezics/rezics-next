-- migrate:up
CREATE TABLE search.book_rank_admission (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  epoch bigint NOT NULL DEFAULT 0 CHECK (epoch BETWEEN 0 AND 9007199254740991),
  erasure_revision bigint NOT NULL CHECK (erasure_revision >= 0)
);

CREATE TABLE search.book_rank_grant (
  id uuid PRIMARY KEY,
  epoch bigint NOT NULL UNIQUE CHECK (epoch BETWEEN 1 AND 9007199254740991),
  erasure_revision bigint NOT NULL CHECK (erasure_revision >= 0),
  physical_target text NOT NULL CHECK (physical_target ~ '^[a-z0-9][a-z0-9-]{0,124}-discovery-g[1-9][0-9]{0,14}$'),
  index_uuid text NOT NULL CHECK (length(index_uuid) BETWEEN 1 AND 160),
  allocation uuid NOT NULL,
  boot uuid NOT NULL,
  reader uuid NOT NULL,
  cut text NOT NULL CHECK (cut ~ '^[0-9a-f]{64}$'),
  publication jsonb NOT NULL CHECK (jsonb_typeof(publication) = 'object' AND octet_length(publication::text) <= 8192),
  slots smallint NOT NULL CHECK (slots BETWEEN 1 AND 64),
  active_limit smallint NOT NULL CHECK (active_limit BETWEEN 1 AND 4 AND active_limit <= slots),
  expires bigint NOT NULL CHECK (expires BETWEEN 1 AND 9007199254740991),
  state text NOT NULL DEFAULT 'reserved',
  activation_receipt jsonb,
  fence uuid,
  drain_receipt jsonb,
  CONSTRAINT book_rank_grant_state CHECK (
    (state = 'reserved' AND activation_receipt IS NULL AND fence IS NULL AND drain_receipt IS NULL)
    OR (state = 'active' AND activation_receipt IS NOT NULL AND fence IS NULL AND drain_receipt IS NULL)
    OR (state = 'fencing' AND fence IS NOT NULL AND drain_receipt IS NULL)
    OR (state = 'retired' AND fence IS NOT NULL AND drain_receipt IS NOT NULL)
  )
);

CREATE UNIQUE INDEX book_rank_grant_open_target ON search.book_rank_grant(physical_target) WHERE state <> 'retired';
CREATE UNIQUE INDEX book_rank_grant_open_boot ON search.book_rank_grant(boot) WHERE state <> 'retired';
CREATE INDEX book_rank_grant_open_cut ON search.book_rank_grant(erasure_revision,epoch) WHERE state <> 'retired';

-- Order migration backfill, first reservations and every later native erasure write.
LOCK TABLE access.erasure, access.erasure_late_item IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO search.book_rank_admission(erasure_revision)
  SELECT CASE WHEN EXISTS (SELECT FROM access.erasure) THEN 1 ELSE 0 END;

CREATE FUNCTION search.guard_book_rank_admission() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RAISE EXCEPTION 'Book rank admission is retained' USING ERRCODE='23514';
  END IF;
  IF NOT (
    (NEW.erasure_revision=OLD.erasure_revision+1 AND NEW.epoch=OLD.epoch)
    OR (NEW.erasure_revision=0 AND OLD.erasure_revision=0 AND NEW.epoch=OLD.epoch+1)
  ) THEN
    RAISE EXCEPTION 'Book rank admission must advance one revision' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER book_rank_admission_advance BEFORE UPDATE OR DELETE ON search.book_rank_admission
  FOR EACH ROW EXECUTE FUNCTION search.guard_book_rank_admission();
CREATE TRIGGER book_rank_admission_retain BEFORE TRUNCATE ON search.book_rank_admission
  FOR EACH STATEMENT EXECUTE FUNCTION search.guard_book_rank_admission();
ALTER TABLE search.book_rank_admission ENABLE ALWAYS TRIGGER book_rank_admission_advance;
ALTER TABLE search.book_rank_admission ENABLE ALWAYS TRIGGER book_rank_admission_retain;

CREATE FUNCTION search.advance_book_rank_erasure_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE search.book_rank_admission SET erasure_revision=erasure_revision+1
    WHERE singleton AND (erasure_revision=0 OR epoch>0);
  IF NOT FOUND AND NOT EXISTS (SELECT FROM search.book_rank_admission WHERE singleton) THEN
    RAISE EXCEPTION 'Book rank admission is missing' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER book_rank_erasure_cut AFTER INSERT ON access.erasure
  FOR EACH ROW EXECUTE FUNCTION search.advance_book_rank_erasure_revision();
CREATE TRIGGER book_rank_erasure_late_cut AFTER INSERT ON access.erasure_late_item
  FOR EACH ROW EXECUTE FUNCTION search.advance_book_rank_erasure_revision();
ALTER TABLE access.erasure ENABLE ALWAYS TRIGGER book_rank_erasure_cut;
ALTER TABLE access.erasure_late_item ENABLE ALWAYS TRIGGER book_rank_erasure_late_cut;

CREATE FUNCTION search.reserve_book_rank_epoch() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE admission search.book_rank_admission%ROWTYPE;
BEGIN
  SELECT * INTO admission FROM search.book_rank_admission WHERE singleton FOR UPDATE NOWAIT;
  -- Initial grants require an empty erasure history. Reopening requires a repaired-reader proof.
  IF NOT FOUND OR admission.erasure_revision<>0 THEN
    RAISE EXCEPTION 'Book rank admission is closed' USING ERRCODE='RX002';
  END IF;
  IF NEW.state <> 'reserved' THEN
    RAISE EXCEPTION 'Book rank grant must start reserved' USING ERRCODE='23514';
  END IF;
  UPDATE search.book_rank_admission SET epoch=epoch+1 WHERE singleton
    RETURNING epoch,erasure_revision INTO NEW.epoch,NEW.erasure_revision;
  RETURN NEW;
END $$;

CREATE TRIGGER book_rank_grant_reserve BEFORE INSERT ON search.book_rank_grant
  FOR EACH ROW EXECUTE FUNCTION search.reserve_book_rank_epoch();
ALTER TABLE search.book_rank_grant ENABLE ALWAYS TRIGGER book_rank_grant_reserve;

-- The receiver client verifies the HMAC. The row also checks the exact signed claim being recorded.
CREATE FUNCTION search.book_rank_grant_receipt(
  grant_row search.book_rank_grant, receipt jsonb, mode text, token uuid
) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
SELECT CASE WHEN jsonb_typeof($2->'claims')='string'
  AND octet_length($2->>'claims')<=32768 AND ($2->>'mac') ~ '^[0-9a-f]{64}$'
THEN ($2->>'claims')::jsonb @> jsonb_build_object(
  'id',$1.id,'epoch',$1.epoch,'index',$1.physical_target,'index_uuid',$1.index_uuid,
  'allocation',$1.allocation,'boot',$1.boot,'cut',$1.cut,'reader',$1.reader,
  'slots',$1.slots,'limit',$1.active_limit,'expires',$1.expires,'mode',$3,'fence',$4)
  AND ($3<>'drained' OR ($2->>'claims')::jsonb @>
    '{"active":0,"readers":0,"waiting":0,"uncertain":0}'::jsonb)
ELSE false END
$$;

CREATE FUNCTION search.guard_book_rank_grant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('DELETE','TRUNCATE') THEN
    RAISE EXCEPTION 'Book rank custody is retained' USING ERRCODE='23514';
  END IF;
  IF (to_jsonb(NEW)-ARRAY['state','activation_receipt','fence','drain_receipt'])
     IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['state','activation_receipt','fence','drain_receipt'])
     OR NOT (
       (OLD.state='reserved' AND NEW.state='active'
         AND search.book_rank_grant_receipt(NEW,NEW.activation_receipt,'active',NULL) IS TRUE)
       OR (OLD.state IN ('reserved','active') AND NEW.state='fencing'
         AND OLD.activation_receipt IS NOT DISTINCT FROM NEW.activation_receipt)
       OR (OLD.state='fencing' AND NEW.state='retired' AND OLD.fence IS NOT DISTINCT FROM NEW.fence
         AND OLD.activation_receipt IS NOT DISTINCT FROM NEW.activation_receipt
         AND search.book_rank_grant_receipt(NEW,NEW.drain_receipt,'drained',NEW.fence) IS TRUE)
     ) THEN
    RAISE EXCEPTION 'Book rank custody transition is invalid' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER book_rank_grant_transition BEFORE UPDATE OR DELETE ON search.book_rank_grant
  FOR EACH ROW EXECUTE FUNCTION search.guard_book_rank_grant();
ALTER TABLE search.book_rank_grant ENABLE ALWAYS TRIGGER book_rank_grant_transition;
CREATE TRIGGER book_rank_grant_retain BEFORE TRUNCATE ON search.book_rank_grant
  FOR EACH STATEMENT EXECUTE FUNCTION search.guard_book_rank_grant();
ALTER TABLE search.book_rank_grant ENABLE ALWAYS TRIGGER book_rank_grant_retain;

CREATE FUNCTION search.require_book_rank_drain_for_search_ack() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cutoff bigint;
BEGIN
  IF NEW.participant <> 'search' THEN RETURN NEW; END IF;
  -- A committed closed gate that has never issued a grant cannot acquire one.
  IF EXISTS (SELECT FROM search.book_rank_admission WHERE singleton AND erasure_revision>0 AND epoch=0) THEN
    RETURN NEW;
  END IF;
  -- Check on the current locked revision or fail serialization on an older snapshot.
  SELECT erasure_revision INTO cutoff FROM search.book_rank_admission WHERE singleton FOR SHARE;
  IF NOT FOUND OR cutoff=0 OR EXISTS (
    SELECT FROM search.book_rank_grant WHERE erasure_revision<cutoff AND state<>'retired'
  ) THEN
    RAISE EXCEPTION 'Book rank readers are pending' USING ERRCODE='RX001';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER book_rank_erasure_ack BEFORE INSERT ON access.erasure_acknowledgement
  FOR EACH ROW EXECUTE FUNCTION search.require_book_rank_drain_for_search_ack();
ALTER TABLE access.erasure_acknowledgement ENABLE ALWAYS TRIGGER book_rank_erasure_ack;

-- migrate:down
LOCK TABLE search.book_rank_grant IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT FROM search.book_rank_grant) THEN
    RAISE EXCEPTION 'Book rank custody requires a forward migration after issuance';
  END IF;
END $$;
DROP TRIGGER book_rank_erasure_ack ON access.erasure_acknowledgement;
DROP FUNCTION search.require_book_rank_drain_for_search_ack();
DROP TRIGGER book_rank_grant_retain ON search.book_rank_grant;
DROP TRIGGER book_rank_grant_transition ON search.book_rank_grant;
DROP FUNCTION search.guard_book_rank_grant();
DROP FUNCTION search.book_rank_grant_receipt(search.book_rank_grant,jsonb,text,uuid);
DROP TRIGGER book_rank_grant_reserve ON search.book_rank_grant;
DROP FUNCTION search.reserve_book_rank_epoch();
DROP TRIGGER book_rank_erasure_late_cut ON access.erasure_late_item;
DROP TRIGGER book_rank_erasure_cut ON access.erasure;
DROP FUNCTION search.advance_book_rank_erasure_revision();
DROP TABLE search.book_rank_grant;
DROP TRIGGER book_rank_admission_retain ON search.book_rank_admission;
DROP TRIGGER book_rank_admission_advance ON search.book_rank_admission;
DROP FUNCTION search.guard_book_rank_admission();
DROP TABLE search.book_rank_admission;
