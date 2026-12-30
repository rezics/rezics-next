-- migrate:up
-- All live-copy writers belong to Main. A physical transfer may carry old
-- inventory. Leave those rows intact and require their actual owner to settle.
CREATE FUNCTION platform_control.reject_main_live_copy() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Main live-copy producer on Platform' USING ERRCODE='23514';
END;
$$;

DO $$
DECLARE target text;
BEGIN
  FOREACH target IN ARRAY ARRAY['live_copy_business_inventory','live_copy_inventory',
    'live_copy_gate','live_copy_hold','live_copy_role_gate','live_copy_transition'] LOOP
    EXECUTE format('CREATE TRIGGER platform_live_copy_fence BEFORE INSERT OR UPDATE ON access.%I
      FOR EACH ROW EXECUTE FUNCTION platform_control.reject_main_live_copy()', target);
    EXECUTE format('ALTER TABLE access.%I ENABLE ALWAYS TRIGGER platform_live_copy_fence', target);
  END LOOP;
END;
$$;

-- migrate:down
DO $$
DECLARE target text;
BEGIN
  FOREACH target IN ARRAY ARRAY['live_copy_business_inventory','live_copy_inventory',
    'live_copy_gate','live_copy_hold','live_copy_role_gate','live_copy_transition'] LOOP
    EXECUTE format('DROP TRIGGER platform_live_copy_fence ON access.%I', target);
  END LOOP;
END;
$$;
DROP FUNCTION platform_control.reject_main_live_copy();
