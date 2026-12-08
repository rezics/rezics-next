-- migrate:up
ALTER TABLE core.publication_authority_epoch ADD COLUMN writer_xid xid8;

CREATE OR REPLACE FUNCTION core.bump_publication_authority(home integer) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  writer xid8 := pg_current_xact_id();
BEGIN
  -- The epoch identifies a committed change. Only a tuple already written
  -- by this transaction can cover another invalidation of the same home.
  IF EXISTS (SELECT FROM core.publication_authority_epoch AS authority
    WHERE home_no=home AND writer_xid=writer AND authority.xmin=writer::xid) THEN
    RETURN;
  END IF;
  UPDATE core.publication_authority_epoch
     SET epoch=epoch+1,writer_xid=writer
   WHERE home_no=home;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Publication authority home is not installed' USING ERRCODE='23514';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION core.reset_publication_authority_on_move() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(NEW.node,NEW.write_state,NEW.moved_to,NEW.epoch)
       IS DISTINCT FROM ROW(OLD.node,OLD.write_state,OLD.moved_to,OLD.epoch) THEN
    UPDATE core.publication_authority_epoch
       SET generation=gen_random_uuid(),epoch=0,writer_xid=NULL
     WHERE home_no=NEW.partition_no;
  END IF;
  RETURN NEW;
END;
$$;

-- migrate:down
CREATE OR REPLACE FUNCTION core.bump_publication_authority(home integer) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE core.publication_authority_epoch
     SET epoch=epoch+1
   WHERE home_no=home;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Publication authority home is not installed' USING ERRCODE='23514';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION core.reset_publication_authority_on_move() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(NEW.node,NEW.write_state,NEW.moved_to,NEW.epoch)
       IS DISTINCT FROM ROW(OLD.node,OLD.write_state,OLD.moved_to,OLD.epoch) THEN
    UPDATE core.publication_authority_epoch
       SET generation=gen_random_uuid(),epoch=0
     WHERE home_no=NEW.partition_no;
  END IF;
  RETURN NEW;
END;
$$;

ALTER TABLE core.publication_authority_epoch DROP COLUMN writer_xid;
