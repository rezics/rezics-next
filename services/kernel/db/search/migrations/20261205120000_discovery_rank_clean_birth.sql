-- migrate:up
ALTER TABLE search.book_rank_admission ADD COLUMN birth_tracking boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION search.guard_book_rank_admission() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RAISE EXCEPTION 'Book rank admission is retained' USING ERRCODE='23514';
  END IF;
  IF NOT (
    (NEW.birth_tracking=OLD.birth_tracking AND (
      (NEW.erasure_revision=OLD.erasure_revision+1 AND NEW.epoch=OLD.epoch)
      OR (NEW.erasure_revision=0 AND OLD.erasure_revision=0 AND NEW.epoch=OLD.epoch+1)
    ))
    OR (NOT OLD.birth_tracking AND NEW.birth_tracking AND OLD.erasure_revision>0
      AND NEW.erasure_revision=OLD.erasure_revision AND NEW.epoch=OLD.epoch)
  ) THEN
    RAISE EXCEPTION 'Book rank admission must advance one revision' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION search.advance_book_rank_erasure_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE search.book_rank_admission SET erasure_revision=erasure_revision+1
    WHERE singleton AND (erasure_revision=0 OR epoch>0 OR birth_tracking);
  IF NOT FOUND AND NOT EXISTS (SELECT FROM search.book_rank_admission WHERE singleton) THEN
    RAISE EXCEPTION 'Book rank admission is missing' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END $$;

CREATE INDEX erasure_uncompleted_rank_birth ON access.erasure(route, account_id) WHERE completed_at IS NULL;
CREATE INDEX erasure_retained_rank_birth ON access.erasure_acknowledgement(route, account_id)
  WHERE retained<>'[]'::jsonb;

CREATE TABLE search.discovery_rank_birth (
  partition_no integer DEFAULT 0 NOT NULL CHECK (partition_no=0),
  prefix text COLLATE "C" NOT NULL,
  generation bigint NOT NULL,
  allocation uuid NOT NULL,
  attempt uuid NOT NULL UNIQUE,
  erasure_revision bigint NOT NULL CHECK (erasure_revision>0),
  lineage text NOT NULL,
  index_uuid text COLLATE "C",
  primary_witness jsonb CHECK (jsonb_typeof(primary_witness)='object' AND octet_length(primary_witness::text)<=1024),
  PRIMARY KEY (prefix,generation),
  FOREIGN KEY (partition_no,prefix,generation)
    REFERENCES search.discovery_generation(partition_no,prefix,generation) ON DELETE CASCADE,
  CHECK ((index_uuid IS NULL)=(primary_witness IS NULL))
);

-- migrate:down
DROP TABLE search.discovery_rank_birth;
DROP INDEX access.erasure_retained_rank_birth;
DROP INDEX access.erasure_uncompleted_rank_birth;

CREATE OR REPLACE FUNCTION search.advance_book_rank_erasure_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE search.book_rank_admission SET erasure_revision=erasure_revision+1
    WHERE singleton AND (erasure_revision=0 OR epoch>0);
  IF NOT FOUND AND NOT EXISTS (SELECT FROM search.book_rank_admission WHERE singleton) THEN
    RAISE EXCEPTION 'Book rank admission is missing' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION search.guard_book_rank_admission() RETURNS trigger LANGUAGE plpgsql AS $$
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

ALTER TABLE search.book_rank_admission DROP COLUMN birth_tracking;
