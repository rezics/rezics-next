-- migrate:up
DROP TRIGGER history_consumer_changed ON core.history_event_consumer;
DROP TRIGGER history_family_consumer_changed ON core.history_event_consumer;

-- A group carries exactly as many invalidations as the original rows. Its
-- single fence write also invalidates each affected coverage proof once.
DROP FUNCTION core.history_family_touch(integer,uuid);
CREATE FUNCTION core.history_family_touch(p_route integer, p_account uuid, p_changes bigint DEFAULT 1) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF p_changes IS NULL OR p_changes < 1 THEN
    RAISE EXCEPTION 'History requires a positive invalidation count' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT FROM access.erasure WHERE route=p_route AND account_id=p_account) THEN
    INSERT INTO core.history_family_fence(account_route,account_id,revision) VALUES(p_route,p_account,p_changes)
      ON CONFLICT(account_route,account_id) DO UPDATE SET revision=core.history_family_fence.revision+p_changes;
    UPDATE core.history_family_coverage SET phase='scan',gap=NULL,proof_id=NULL,next_run=now()
      WHERE account_route=p_route AND account_id=p_account;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION core.history_consumer_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r record;
BEGIN
  -- The transition includes only inserted receipts, never a conflicting
  -- replay. The independent BEFORE identity enrollment still sees each row.
  IF NOT EXISTS (SELECT FROM added) OR NOT EXISTS (SELECT FROM access.erasure) THEN RETURN NULL; END IF;
  -- Replan the exact lookups at current directory density. A plan cached
  -- while the locator table was empty can keep scanning the growing heap.
  FOR r IN EXECUTE $roles$
    WITH events AS (
      SELECT partition_no,position,event_seq,count(*) AS changes
        FROM added GROUP BY partition_no,position,event_seq
    )
    SELECT l.account_route,l.account_id,sum(e.changes)::bigint AS changes
      FROM events e CROSS JOIN LATERAL (
        SELECT account_route,account_id FROM core.history_locator
         WHERE partition_no=e.partition_no AND artifact_type='outbox-event/v1'
           AND locator=decode('0102','hex')||int2send(e.partition_no::smallint)||
                       int8send(e.position)||int2send(e.event_seq::smallint)
         ORDER BY account_route,account_id LIMIT 65
      ) l
     GROUP BY l.account_route,l.account_id ORDER BY l.account_route,l.account_id
  $roles$ LOOP
    PERFORM core.history_family_touch(r.account_route,r.account_id,r.changes);
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION core.history_family_consumer_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE p integer; k bytea; routes integer[]; accounts uuid[];
BEGIN
  -- Family invalidation requires an erasure. So does a preference job by
  -- its immediate barrier FK and barrier_id=account_id constraint.
  IF NOT EXISTS (SELECT FROM access.erasure) THEN RETURN NULL; END IF;
  IF TG_OP='DELETE' THEN
    p:=OLD.partition_no;
    k:=decode('0102','hex')||int2send(p::smallint)||int8send(OLD.position)||int2send(OLD.event_seq::smallint);
  ELSE
    p:=NEW.partition_no;
    k:=decode('0102','hex')||int2send(p::smallint)||int8send(NEW.position)||int2send(NEW.event_seq::smallint);
  END IF;
  -- Pair OLD and NEW on the real row even when an address changes. Keep
  -- the original wake-before-fence order and each owner's independent cap.
  -- Bind the address as a one-row input. The first few locator keys
  -- can still have high estimated frequencies after unrelated growth.
  EXECUTE $roles$
    WITH events AS MATERIALIZED (SELECT $1::integer AS p,$2::bytea AS k)
    SELECT array_agg(account_route ORDER BY account_route,account_id),
           array_agg(account_id ORDER BY account_route,account_id)
      FROM events e CROSS JOIN LATERAL (
        SELECT account_route,account_id FROM core.history_locator
         WHERE partition_no=e.p AND artifact_type='outbox-event/v1' AND locator=e.k
         ORDER BY account_route,account_id LIMIT 65
      ) l
  $roles$ INTO routes,accounts USING p,k;
  IF accounts IS NULL THEN RETURN NULL; END IF;
  IF TG_OP='UPDATE' AND OLD.state IS DISTINCT FROM NEW.state THEN
    FOR i IN 1..least(64,cardinality(accounts)) LOOP
      PERFORM core.history_wake_account(routes[i],accounts[i]);
    END LOOP;
  END IF;
  FOR i IN 1..cardinality(accounts) LOOP
    PERFORM core.history_family_touch(routes[i],accounts[i]);
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE TRIGGER history_consumer_changed AFTER INSERT ON core.history_event_consumer REFERENCING NEW TABLE AS added FOR EACH STATEMENT EXECUTE FUNCTION core.history_consumer_changed();
CREATE TRIGGER history_family_consumer_changed AFTER DELETE OR UPDATE ON core.history_event_consumer FOR EACH ROW EXECUTE FUNCTION core.history_family_consumer_changed();

-- migrate:down
DROP TRIGGER history_consumer_changed ON core.history_event_consumer;
DROP TRIGGER history_family_consumer_changed ON core.history_event_consumer;
DROP FUNCTION core.history_family_touch(integer,uuid,bigint);

CREATE FUNCTION core.history_family_touch(p_route integer, p_account uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
 -- Before erasure there is no issuer or aggregate to invalidate.
 IF EXISTS(SELECT 1 FROM access.erasure WHERE route=p_route AND account_id=p_account) THEN
  INSERT INTO core.history_family_fence(account_route,account_id) VALUES(p_route,p_account)
   ON CONFLICT(account_route,account_id) DO UPDATE SET revision=core.history_family_fence.revision+1;
  UPDATE core.history_family_coverage SET phase='scan',gap=NULL,proof_id=NULL,next_run=now()
   WHERE account_route=p_route AND account_id=p_account;
 END IF;
END; $$;

CREATE OR REPLACE FUNCTION core.history_consumer_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r record; k bytea;
BEGIN
 IF OLD.state=NEW.state THEN RETURN NEW; END IF;
 k:=decode('0102','hex') || int2send(NEW.partition_no::smallint) || int8send(NEW.position) || int2send(NEW.event_seq::smallint);
 FOR r IN SELECT account_route,account_id FROM core.history_locator
   WHERE partition_no=NEW.partition_no AND artifact_type='outbox-event/v1' AND locator=k
   ORDER BY account_route,account_id LIMIT 64
 LOOP PERFORM core.history_wake_account(r.account_route,r.account_id); END LOOP;
 RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION core.history_family_consumer_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r record; p integer; k bytea;
BEGIN
 IF TG_OP='DELETE' THEN
  p:=OLD.partition_no; k:=decode('0102','hex')||int2send(p::smallint)||int8send(OLD.position)||int2send(OLD.event_seq::smallint);
 ELSE
  p:=NEW.partition_no; k:=decode('0102','hex')||int2send(p::smallint)||int8send(NEW.position)||int2send(NEW.event_seq::smallint);
 END IF;
 FOR r IN SELECT account_route,account_id FROM core.history_locator
  WHERE partition_no=p AND artifact_type='outbox-event/v1' AND locator=k
  ORDER BY account_route,account_id LIMIT 65
 LOOP PERFORM core.history_family_touch(r.account_route,r.account_id); END LOOP;
 RETURN NULL;
END; $$;

CREATE TRIGGER history_consumer_changed AFTER UPDATE OF state ON core.history_event_consumer FOR EACH ROW EXECUTE FUNCTION core.history_consumer_changed();

CREATE TRIGGER history_family_consumer_changed AFTER INSERT OR DELETE OR UPDATE ON core.history_event_consumer FOR EACH ROW EXECUTE FUNCTION core.history_family_consumer_changed();
