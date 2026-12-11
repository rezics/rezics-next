-- migrate:up
-- This is an internal candidate census, never an anonymous disclosure count.
-- Backfill once under the migration lock; runtime readers only seek one row.
LOCK TABLE community.realm IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE community.realm_discovery_population (
  partition_no integer PRIMARY KEY CHECK (partition_no BETWEEN 0 AND 4095),
  population bigint NOT NULL CHECK (population >= 0)
);
INSERT INTO community.realm_discovery_population (partition_no, population)
SELECT p, count(s.realm_id)
FROM generate_series(0,4095) p
LEFT JOIN community.realm s ON (s.route >> 4) = p
GROUP BY p;

CREATE FUNCTION community.maintain_realm_discovery_population() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE community.realm_discovery_population SET population = population +
    CASE WHEN TG_OP = 'INSERT' THEN 1 ELSE -1 END
    WHERE partition_no = (COALESCE(NEW.route, OLD.route) >> 4);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Realms discovery census is unavailable' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER realm_discovery_population AFTER INSERT OR DELETE ON community.realm
FOR EACH ROW EXECUTE FUNCTION community.maintain_realm_discovery_population();

CREATE FUNCTION community.reset_realm_discovery_population() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE community.realm_discovery_population SET population = 0;
  RETURN NULL;
END;
$$;
CREATE TRIGGER realm_discovery_population_truncate AFTER TRUNCATE ON community.realm
FOR EACH STATEMENT EXECUTE FUNCTION community.reset_realm_discovery_population();

-- migrate:down
-- Forward only: the generation census is retained with native identities.
