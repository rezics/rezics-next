-- migrate:up
ALTER TABLE semantic.title_input_home_revision ADD COLUMN writer_xid xid8;

CREATE OR REPLACE FUNCTION semantic.bump_title_input_home_revision(home integer) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  writer xid8 := pg_current_xact_id();
BEGIN
  IF home IS NULL OR home < 0 OR home > 4095 THEN
    RAISE EXCEPTION 'Invalid Semantic title-input home %', home USING ERRCODE = '23514';
  END IF;
  -- A restored stamp or an independently written tuple cannot suppress a change.
  -- A tuple made by a subtransaction can conservatively advance again.
  IF EXISTS (SELECT FROM semantic.title_input_home_revision h WHERE h.partition_no=home
             AND h.writer_xid=writer AND h.xmin=writer::xid) THEN RETURN; END IF;
  INSERT INTO semantic.title_input_home_revision(partition_no,revision,writer_xid)
  VALUES(home,1,writer)
  ON CONFLICT(partition_no) DO UPDATE
    SET revision=semantic.title_input_home_revision.revision+1,writer_xid=EXCLUDED.writer_xid;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.bump_title_input_revision_all_homes() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  writer xid8 := pg_current_xact_id();
BEGIN
  UPDATE semantic.title_input_home_revision SET revision=revision+1,writer_xid=writer
    WHERE writer_xid IS DISTINCT FROM writer OR xmin<>writer::xid;
  RETURN NULL;
END;
$$;

-- migrate:down
CREATE OR REPLACE FUNCTION semantic.bump_title_input_home_revision(home integer) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF home IS NULL OR home < 0 OR home > 4095 THEN
    RAISE EXCEPTION 'Invalid Semantic title-input home %', home USING ERRCODE = '23514';
  END IF;
  INSERT INTO semantic.title_input_home_revision(partition_no,revision)
  VALUES(home,1)
  ON CONFLICT(partition_no) DO UPDATE
    SET revision=semantic.title_input_home_revision.revision+1;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.bump_title_input_revision_all_homes() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE semantic.title_input_home_revision SET revision=revision+1;
  RETURN NULL;
END;
$$;

ALTER TABLE semantic.title_input_home_revision DROP COLUMN writer_xid;
