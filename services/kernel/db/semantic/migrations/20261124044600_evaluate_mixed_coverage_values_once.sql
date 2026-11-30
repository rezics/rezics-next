-- migrate:up
-- Each capture and immutable settlement must be decoded once on this native observation.
-- The physical LATERAL boundary also prevents pulling its expression into every fence predicate.
DO $migration$
DECLARE entry record; definition text;
BEGIN
  FOR entry IN SELECT * FROM (VALUES
    ('semantic.public_filter_mixed_repair_domain(text)'::regprocedure,'WITH RECURSIVE shape AS (','WITH RECURSIVE shape AS MATERIALIZED ('),
    ('semantic.public_filter_mixed_physical_cut(text,text,uuid,uuid,text,boolean)'::regprocedure,'AS evidence) settled','AS evidence OFFSET 0) settled')
  ) AS changes(routine, original, replacement) LOOP
    definition := pg_get_functiondef(entry.routine);
    IF cardinality(string_to_array(definition,entry.original)) <> 2 THEN
      RAISE EXCEPTION 'Unexpected native mixed coverage definition for %', entry.routine;
    END IF;
    EXECUTE replace(definition,entry.original,entry.replacement);
  END LOOP;
END
$migration$;

-- migrate:down
DO $migration$
DECLARE entry record; definition text;
BEGIN
  FOR entry IN SELECT * FROM (VALUES
    ('semantic.public_filter_mixed_repair_domain(text)'::regprocedure,'WITH RECURSIVE shape AS MATERIALIZED (','WITH RECURSIVE shape AS ('),
    ('semantic.public_filter_mixed_physical_cut(text,text,uuid,uuid,text,boolean)'::regprocedure,'AS evidence OFFSET 0) settled','AS evidence) settled')
  ) AS changes(routine, original, replacement) LOOP
    definition := pg_get_functiondef(entry.routine);
    IF cardinality(string_to_array(definition,entry.original)) <> 2 THEN
      RAISE EXCEPTION 'Unexpected native mixed coverage definition for %', entry.routine;
    END IF;
    EXECUTE replace(definition,entry.original,entry.replacement);
  END LOOP;
END
$migration$;
