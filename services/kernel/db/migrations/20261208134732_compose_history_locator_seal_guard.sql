-- migrate:up
CREATE OR REPLACE FUNCTION core.history_guard_locator() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE guard_phase text;
BEGIN
  INSERT INTO core.history_seal AS seal (partition_no, account_route, account_id)
    VALUES (NEW.partition_no, NEW.account_route, NEW.account_id)
    ON CONFLICT (partition_no, account_route, account_id) DO SELECT FOR SHARE
    RETURNING seal.phase INTO STRICT guard_phase;
  IF guard_phase <> 'open' THEN
    RAISE EXCEPTION 'history account partition is sealed' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

-- migrate:down
CREATE OR REPLACE FUNCTION core.history_guard_locator() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE guard_phase text;
BEGIN
  INSERT INTO core.history_seal (partition_no, account_route, account_id)
    VALUES (NEW.partition_no, NEW.account_route, NEW.account_id) ON CONFLICT DO NOTHING;
  SELECT phase INTO STRICT guard_phase FROM core.history_seal
    WHERE partition_no = NEW.partition_no AND account_route = NEW.account_route AND account_id = NEW.account_id
    FOR SHARE;
  IF guard_phase <> 'open' THEN
    RAISE EXCEPTION 'history account partition is sealed' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
