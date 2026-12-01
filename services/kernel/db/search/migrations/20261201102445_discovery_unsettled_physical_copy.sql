-- migrate:up
CREATE INDEX discovery_copy_unsettled ON search.discovery_copy (prefix,generation) WHERE NOT settled;

CREATE FUNCTION search.discovery_replacement_physical_pending(prefix text, generation bigint, physical_target text)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM search.discovery_copy p WHERE (p.prefix,p.generation)=($1,$2) AND NOT p.settled)
  OR EXISTS (SELECT 1 FROM search.identity_receiving_native_pending p WHERE p.physical_target=$3)
$$;

-- migrate:down
DROP FUNCTION search.discovery_replacement_physical_pending(text,bigint,text);
DROP INDEX search.discovery_copy_unsettled;
