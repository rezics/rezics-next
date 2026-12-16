-- migrate:up
-- Keep the complete title clock for observers of absence, aliases and
-- populations. Only a reader of an already existing singleton may also
-- use the prior revision carried over a run of fresh originals.
ALTER TABLE semantic.title_input_home_revision
  ADD COLUMN initial_subject uuid,
  ADD COLUMN prior_revision bigint,
  ADD CONSTRAINT title_input_initial_witness CHECK (
    (initial_subject IS NULL)=(prior_revision IS NULL)
    AND (prior_revision IS NULL OR (prior_revision>=0 AND prior_revision<revision)));

-- Establish the fresh key on the inserted row before Identity captures
-- dirty state. If a different trigger arrives first the change is broad.
ALTER TRIGGER title_input_revision_subject ON semantic.subject RENAME TO birth_title_input_revision_subject;

CREATE FUNCTION semantic.touch_title_input_home(home integer, member uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  writer xid8 := pg_current_xact_id();
  fresh uuid;
BEGIN
  IF home IS NULL OR home < 0 OR home > 4095 THEN
    RAISE EXCEPTION 'Invalid Semantic title-input home %', home USING ERRCODE='23514';
  END IF;

  -- Only a row owned by this full transaction can continue its initial
  -- Subject. A second key or a general mutation retires the exception
  -- without advancing the full clock twice. Rollback restores both.
  SELECT h.initial_subject INTO fresh FROM semantic.title_input_home_revision h
    WHERE h.partition_no=home AND h.writer_xid=writer AND h.xmin=writer::xid;
  IF FOUND THEN
    IF fresh IS NOT NULL AND fresh IS DISTINCT FROM member THEN
      UPDATE semantic.title_input_home_revision
        SET initial_subject=NULL,prior_revision=NULL WHERE partition_no=home;
    END IF;
    RETURN;
  END IF;

  UPDATE semantic.title_input_home_revision
     SET revision=revision+1,writer_xid=writer,initial_subject=NULL,prior_revision=NULL
   WHERE partition_no=home;
  -- All 4,096 homes are seeded before source writes. Recreating a lost
  -- clock here could make an old observation current again.
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Missing Semantic title-input home %', home USING ERRCODE='23514';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.bump_title_input_home_revision(home integer) RETURNS void
    LANGUAGE sql
    AS $$
  SELECT semantic.touch_title_input_home(home,NULL);
$$;

CREATE OR REPLACE FUNCTION semantic.bump_title_input_revision_all_homes() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  writer xid8 := pg_current_xact_id();
BEGIN
  -- Truncation also covers a home touched by an earlier insert in this transaction.
  UPDATE semantic.title_input_home_revision
    SET revision=CASE WHEN writer_xid=writer AND xmin=writer::xid THEN revision ELSE revision+1 END,
        writer_xid=writer,initial_subject=NULL,prior_revision=NULL
    WHERE writer_xid IS DISTINCT FROM writer OR xmin<>writer::xid OR initial_subject IS NOT NULL;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.bump_title_input_revision_identity_mapping() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  old_source integer;
  old_control integer;
  new_source integer;
  new_control integer;
  home integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    old_source := OLD.route / 16;
    old_control := OLD.control_partition;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_source := NEW.route / 16;
    new_control := NEW.control_partition;
  END IF;
  -- A native self mapping inserts one home. Moves still visit every
  -- distinct old/new source and control in the same lock order.
  IF TG_OP = 'INSERT' AND new_source = new_control THEN
    IF TG_TABLE_SCHEMA='semantic' AND TG_TABLE_NAME='identity_epoch_mapping' THEN
      IF NEW.original=NEW.terminal AND NEW.original=NEW.control_group THEN
        PERFORM semantic.touch_title_input_home(new_source,NEW.original);
        RETURN NEW;
      END IF;
    END IF;
    PERFORM semantic.bump_title_input_home_revision(new_source);
    RETURN NEW;
  END IF;
  FOR home IN
    SELECT DISTINCT affected.home
    FROM unnest(ARRAY[old_source,old_control,new_source,new_control]) AS affected(home)
    WHERE affected.home IS NOT NULL
    ORDER BY affected.home
  LOOP
    PERFORM semantic.bump_title_input_home_revision(home);
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.bump_title_input_revision_partition() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  old_home integer;
  new_home integer;
BEGIN
  -- The deployed trigger names this typed column. Do not turn the entire
  -- Subject, Fact or identity row into JSON just to locate its home.
  IF TG_ARGV[0] IS DISTINCT FROM 'partition_no' THEN
    RAISE EXCEPTION 'Unexpected Semantic title input key' USING ERRCODE='23514';
  END IF;
  IF TG_OP='INSERT' AND TG_TABLE_SCHEMA='semantic' THEN
    IF TG_TABLE_NAME='identity_epoch_group' THEN
      IF NEW.observed_count=1 THEN
        PERFORM semantic.touch_title_input_home(NEW.partition_no,NEW.terminal);
        RETURN NEW;
      END IF;
    ELSIF TG_TABLE_NAME='identity_epoch_original' THEN
      IF NEW.original=NEW.terminal AND NEW.source_partition=NEW.partition_no THEN
        PERFORM semantic.touch_title_input_home(NEW.partition_no,NEW.original);
        RETURN NEW;
      END IF;
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'identity_epoch_original' AND TG_OP = 'DELETE' THEN
    -- The generation switch already changed the live title input.
    IF EXISTS (
      SELECT 1 FROM semantic.identity_epoch_prearm_bridge d
      WHERE (d.partition_no,d.generation)=(OLD.partition_no,OLD.generation)
        AND d.reclaim_transaction_id IS NOT NULL
    ) THEN RETURN OLD; END IF;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    old_home := OLD.partition_no;
    PERFORM semantic.bump_title_input_home_revision(old_home);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_home := NEW.partition_no;
    IF new_home IS DISTINCT FROM old_home THEN
      PERFORM semantic.bump_title_input_home_revision(new_home);
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.bump_title_input_revision_route() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  old_home integer;
  new_home integer;
BEGIN
  -- The deployed trigger names this typed column. Do not turn the entire
  -- Subject, Fact or identity row into JSON just to locate its home.
  IF TG_ARGV[0] IS DISTINCT FROM 'route' THEN
    RAISE EXCEPTION 'Unexpected Semantic title input key' USING ERRCODE='23514';
  END IF;
  -- Only these typed, one-original writes can extend a fresh Subject.
  -- Any other change, including a key move within a home, is conservative.
  IF TG_TABLE_SCHEMA='semantic' THEN
    IF TG_OP='INSERT' AND TG_TABLE_NAME IN ('subject','revision','fact','term_head','candidate','record_lifecycle') THEN
      -- A caller supplying an ID cannot assert freshness. Only an actual
      -- native insert establishes the exception, after the route and key
      -- constraints and before any child input. A missing clock or a prior
      -- write in this transaction takes the ordinary path below.
      IF TG_RELID='semantic.subject'::regclass AND TG_WHEN='AFTER' THEN
        UPDATE semantic.title_input_home_revision AS h
           SET revision=h.revision+1,writer_xid=pg_current_xact_id(),
               initial_subject=NEW.subject_id,prior_revision=coalesce(h.prior_revision,h.revision)
         WHERE h.partition_no=NEW.route/16
           AND (h.writer_xid IS DISTINCT FROM pg_current_xact_id() OR h.xmin<>pg_current_xact_id()::xid);
        IF FOUND THEN RETURN NEW; END IF;
      END IF;
      PERFORM semantic.touch_title_input_home(NEW.route/16,NEW.subject_id);
      RETURN NEW;
    ELSIF TG_TABLE_NAME='identity_epoch_dirty' AND TG_OP<>'DELETE' THEN
      IF TG_OP='INSERT' OR (OLD.route,OLD.original)=(NEW.route,NEW.original) THEN
        PERFORM semantic.touch_title_input_home(NEW.route/16,NEW.original);
        RETURN NEW;
      END IF;
    END IF;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    old_home := OLD.route / 16;
    PERFORM semantic.bump_title_input_home_revision(old_home);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_home := NEW.route / 16;
    IF new_home IS DISTINCT FROM old_home THEN
      PERFORM semantic.bump_title_input_home_revision(new_home);
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

-- migrate:down
ALTER TRIGGER birth_title_input_revision_subject ON semantic.subject RENAME TO title_input_revision_subject;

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

CREATE OR REPLACE FUNCTION semantic.bump_title_input_revision_identity_mapping() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  old_source integer;
  old_control integer;
  new_source integer;
  new_control integer;
  home integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    old_source := OLD.route / 16;
    old_control := OLD.control_partition;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_source := NEW.route / 16;
    new_control := NEW.control_partition;
  END IF;
  -- A native self mapping inserts one home. Moves still visit every
  -- distinct old/new source and control in the same lock order.
  IF TG_OP = 'INSERT' AND new_source = new_control THEN
    PERFORM semantic.bump_title_input_home_revision(new_source);
    RETURN NEW;
  END IF;
  FOR home IN
    SELECT DISTINCT affected.home
    FROM unnest(ARRAY[old_source,old_control,new_source,new_control]) AS affected(home)
    WHERE affected.home IS NOT NULL
    ORDER BY affected.home
  LOOP
    PERFORM semantic.bump_title_input_home_revision(home);
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.bump_title_input_revision_partition() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  old_home integer;
  new_home integer;
BEGIN
  -- The deployed trigger names this typed column. Do not turn the entire
  -- Subject, Fact or identity row into JSON just to locate its home.
  IF TG_ARGV[0] IS DISTINCT FROM 'partition_no' THEN
    RAISE EXCEPTION 'Unexpected Semantic title input key' USING ERRCODE='23514';
  END IF;
  IF TG_TABLE_NAME = 'identity_epoch_original' AND TG_OP = 'DELETE' THEN
    -- The generation switch already changed the live title input.
    IF EXISTS (
      SELECT 1 FROM semantic.identity_epoch_prearm_bridge d
      WHERE (d.partition_no,d.generation)=(OLD.partition_no,OLD.generation)
        AND d.reclaim_transaction_id IS NOT NULL
    ) THEN RETURN OLD; END IF;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    old_home := OLD.partition_no;
    PERFORM semantic.bump_title_input_home_revision(old_home);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_home := NEW.partition_no;
    IF new_home IS DISTINCT FROM old_home THEN
      PERFORM semantic.bump_title_input_home_revision(new_home);
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.bump_title_input_revision_route() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  old_home integer;
  new_home integer;
BEGIN
  -- The deployed trigger names this typed column. Do not turn the entire
  -- Subject, Fact or identity row into JSON just to locate its home.
  IF TG_ARGV[0] IS DISTINCT FROM 'route' THEN
    RAISE EXCEPTION 'Unexpected Semantic title input key' USING ERRCODE='23514';
  END IF;
  IF TG_OP <> 'INSERT' THEN
    old_home := OLD.route / 16;
    PERFORM semantic.bump_title_input_home_revision(old_home);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_home := NEW.route / 16;
    IF new_home IS DISTINCT FROM old_home THEN
      PERFORM semantic.bump_title_input_home_revision(new_home);
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP FUNCTION semantic.touch_title_input_home(integer,uuid);
ALTER TABLE semantic.title_input_home_revision
  DROP CONSTRAINT title_input_initial_witness, DROP COLUMN initial_subject, DROP COLUMN prior_revision;
