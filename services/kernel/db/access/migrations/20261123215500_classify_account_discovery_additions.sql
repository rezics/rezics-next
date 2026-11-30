-- migrate:up
-- Four original writer lanes match the existing native Account authority lock order.
-- They retain the last committed positive transition, including a late lower XID.
CREATE TABLE access.account_discovery_addition (
  lane integer PRIMARY KEY CHECK (lane BETWEEN 0 AND 3),
  native_transaction xid8
);
INSERT INTO access.account_discovery_addition(lane) SELECT generate_series(0,3);

CREATE FUNCTION access.record_account_discovery_addition(home integer) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE access.account_discovery_addition SET native_transaction=pg_current_xact_id()
    WHERE lane=home%4;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing Account discovery addition lane' USING ERRCODE='40001'; END IF;
END $$;

CREATE FUNCTION access.account_discovery_additions_visible(original pg_snapshot) RETURNS boolean
LANGUAGE sql STABLE STRICT AS $$
  SELECT count(*)=4 AND bool_and(native_transaction IS NULL OR pg_visible_in_snapshot(native_transaction,original))
  FROM access.account_discovery_addition
$$;

-- Enforce original PIT capture for existing readers as soon as the writer changes.
-- START and FINAL return no native receipt when an addition committed after the cut.
CREATE FUNCTION access.check_public_filter_additions() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE original uuid;
BEGIN
  IF TG_TABLE_SCHEMA='semantic' THEN original:=NEW.bootstrap;
  ELSE
    SELECT s.bootstrap INTO original FROM semantic.public_filter_population_start s
      WHERE (s.partition_no,s.id,s.observation)=(NEW.partition_no,NEW.id,NEW.observation);
  END IF;
  IF EXISTS (SELECT FROM semantic.public_filter_bootstrap b
      JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(b.partition_no,b.read_definition)
      WHERE (b.partition_no,b.bootstrap)=(NEW.partition_no,original) AND '["domain","accounts"]'=ANY(d.coverage_keys)
        AND NOT access.account_discovery_additions_visible(b.native_snapshot)) THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER account_additions_start BEFORE INSERT ON semantic.public_filter_population_start
  FOR EACH ROW WHEN (NEW.consumer LIKE '%discovery-g%') EXECUTE FUNCTION access.check_public_filter_additions();
CREATE TRIGGER account_additions_final BEFORE UPDATE OF state ON search.public_filter_coverage_page
  FOR EACH ROW WHEN (NEW.state='finished' AND OLD.state='sealed' AND NEW.consumer LIKE '%discovery-g%') EXECUTE FUNCTION access.check_public_filter_additions();

CREATE OR REPLACE FUNCTION access.account_discovery_after() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r integer; a uuid; v bigint; delta integer := 0;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF OLD.state = 'active' AND NOT OLD.authn_fenced THEN delta := delta - 1; END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    IF NEW.state = 'active' AND NOT NEW.authn_fenced THEN delta := delta + 1; END IF;
    r := NEW.route; a := NEW.account_id; v := NEW.discovery_revision;
  ELSE
    r := OLD.route; a := OLD.account_id; v := nextval('access.account_discovery_revision');
  END IF;
  UPDATE access.account_discovery_population SET population = population + delta, revision = v WHERE partition_no = r >> 4;
  -- The original public Account domain excludes missing, non-active and fenced rows.
  -- A claim-cursor redrive changes only the writer revision. The exact claim trigger
  -- already classifies and retains any reduction in its original claim home.
  IF TG_OP='INSERT' OR (TG_OP='UPDATE' AND (OLD.state<>'active' OR OLD.authn_fenced OR
      (pg_trigger_depth()=1 AND
       (to_jsonb(OLD)-'discovery_revision')=(to_jsonb(NEW)-'discovery_revision') AND EXISTS (
         SELECT FROM access.account_discovery_claim_cursor c
         WHERE (c.route,c.account_id)=(r,a) AND c.xmin=pg_current_xact_id()::xid
       )))) THEN
    PERFORM access.record_account_discovery_addition(r >> 4);
  ELSE
    PERFORM semantic.enqueue_account_public_filter(partition_no,revision,claim_revision)
      FROM access.account_discovery_population WHERE partition_no=r >> 4;
  END IF;
  IF TG_OP <> 'UPDATE' OR NOT access.native_terminal_account_ready(OLD) THEN
    INSERT INTO access.account_discovery_intent VALUES (r, a, v)
      ON CONFLICT (route, account_id) DO UPDATE SET revision = EXCLUDED.revision;
  END IF;
  IF TG_OP = 'DELETE' OR NEW.state = 'deleted' THEN
    DELETE FROM access.account_discovery_claim_cursor WHERE route = r AND account_id = a;
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION access.account_discovery_claim_after() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r integer; v bigint;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD.route; v := nextval('access.account_discovery_revision');
  ELSE r := NEW.route; v := NEW.discovery_revision; END IF;
  UPDATE access.account_discovery_population SET claim_revision = v WHERE partition_no = r >> 4;
  -- Only an exact active claim could have contributed text or a navigation target.
  -- Losing or transferring that claim retains the ordinary whole-population barrier.
  IF TG_OP='INSERT' OR (TG_OP='UPDATE' AND OLD.state<>'active') THEN
    PERFORM access.record_account_discovery_addition(r >> 4);
  ELSE
    PERFORM semantic.enqueue_account_public_filter(partition_no,revision,claim_revision)
      FROM access.account_discovery_population WHERE partition_no=r >> 4;
  END IF;
  IF TG_OP <> 'INSERT' AND OLD.account_id IS NOT NULL THEN
    INSERT INTO access.account_discovery_claim_intent VALUES (r, OLD.account_id, v)
      ON CONFLICT (route, account_id) DO UPDATE SET revision = EXCLUDED.revision;
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.account_id IS NOT NULL THEN
    INSERT INTO access.account_discovery_claim_intent VALUES (r, NEW.account_id, v)
      ON CONFLICT (route, account_id) DO UPDATE SET revision = EXCLUDED.revision;
  END IF;
  RETURN NULL;
END $$;

-- migrate:down
DROP TRIGGER account_additions_final ON search.public_filter_coverage_page;
DROP TRIGGER account_additions_start ON semantic.public_filter_population_start;
DROP FUNCTION access.check_public_filter_additions();

CREATE OR REPLACE FUNCTION access.account_discovery_after() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r integer; a uuid; v bigint; delta integer := 0;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF OLD.state = 'active' AND NOT OLD.authn_fenced THEN delta := delta - 1; END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    IF NEW.state = 'active' AND NOT NEW.authn_fenced THEN delta := delta + 1; END IF;
    r := NEW.route; a := NEW.account_id; v := NEW.discovery_revision;
  ELSE
    r := OLD.route; a := OLD.account_id; v := nextval('access.account_discovery_revision');
  END IF;
  UPDATE access.account_discovery_population SET population = population + delta, revision = v WHERE partition_no = r >> 4;
  PERFORM semantic.enqueue_account_public_filter(partition_no,revision,claim_revision)
    FROM access.account_discovery_population WHERE partition_no=r >> 4;
  IF TG_OP <> 'UPDATE' OR NOT access.native_terminal_account_ready(OLD) THEN
    INSERT INTO access.account_discovery_intent VALUES (r, a, v)
      ON CONFLICT (route, account_id) DO UPDATE SET revision = EXCLUDED.revision;
  END IF;
  IF TG_OP = 'DELETE' OR NEW.state = 'deleted' THEN
    DELETE FROM access.account_discovery_claim_cursor WHERE route = r AND account_id = a;
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION access.account_discovery_claim_after() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r integer; v bigint;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD.route; v := nextval('access.account_discovery_revision');
  ELSE r := NEW.route; v := NEW.discovery_revision; END IF;
  UPDATE access.account_discovery_population SET claim_revision = v WHERE partition_no = r >> 4;
  PERFORM semantic.enqueue_account_public_filter(partition_no,revision,claim_revision)
    FROM access.account_discovery_population WHERE partition_no=r >> 4;
  IF TG_OP <> 'INSERT' AND OLD.account_id IS NOT NULL THEN
    INSERT INTO access.account_discovery_claim_intent VALUES (r, OLD.account_id, v)
      ON CONFLICT (route, account_id) DO UPDATE SET revision = EXCLUDED.revision;
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.account_id IS NOT NULL THEN
    INSERT INTO access.account_discovery_claim_intent VALUES (r, NEW.account_id, v)
      ON CONFLICT (route, account_id) DO UPDATE SET revision = EXCLUDED.revision;
  END IF;
  RETURN NULL;
END $$;
DROP FUNCTION access.account_discovery_additions_visible(pg_snapshot);
DROP FUNCTION access.record_account_discovery_addition(integer);
DROP TABLE access.account_discovery_addition;
