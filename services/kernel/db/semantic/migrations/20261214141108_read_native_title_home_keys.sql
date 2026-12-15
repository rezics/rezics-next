-- migrate:up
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

-- migrate:down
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
    old_source := (to_jsonb(OLD)->>'route')::integer / 16;
    old_control := (to_jsonb(OLD)->>'control_partition')::integer;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_source := (to_jsonb(NEW)->>'route')::integer / 16;
    new_control := (to_jsonb(NEW)->>'control_partition')::integer;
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
  IF TG_TABLE_NAME = 'identity_epoch_original' AND TG_OP = 'DELETE' THEN
    -- The generation switch already changed the live title input.
    IF EXISTS (
      SELECT 1 FROM semantic.identity_epoch_prearm_bridge d
      WHERE (d.partition_no,d.generation)=(OLD.partition_no,OLD.generation)
        AND d.reclaim_transaction_id IS NOT NULL
    ) THEN RETURN OLD; END IF;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    old_home := (to_jsonb(OLD)->>TG_ARGV[0])::integer;
    PERFORM semantic.bump_title_input_home_revision(old_home);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_home := (to_jsonb(NEW)->>TG_ARGV[0])::integer;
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
  IF TG_OP <> 'INSERT' THEN
    old_home := (to_jsonb(OLD)->>TG_ARGV[0])::integer / 16;
    PERFORM semantic.bump_title_input_home_revision(old_home);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_home := (to_jsonb(NEW)->>TG_ARGV[0])::integer / 16;
    IF new_home IS DISTINCT FROM old_home THEN
      PERFORM semantic.bump_title_input_home_revision(new_home);
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
