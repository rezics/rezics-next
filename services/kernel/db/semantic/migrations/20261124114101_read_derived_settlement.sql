-- migrate:up
-- Warm only the installed home-zero acknowledgements. Uncovered historical receipts decode on read.
UPDATE search.public_filter_execution e SET repair_settlement_native=NULL
FROM search.public_filter_coverage_home h
WHERE h.partition_no=0 AND h.source_home=0
  AND (e.partition_no,e.observation,e.id)=(h.partition_no,h.acknowledged_observation,h.acknowledged_execution)
  AND e.repair_settlement IS NOT NULL AND e.repair_settlement_native IS NULL;
DO $migration$
DECLARE definition text := pg_get_functiondef('semantic.public_filter_mixed_physical_cut(text,text,uuid,uuid,text,boolean)'::regprocedure);
BEGIN
  IF cardinality(string_to_array(definition,$before$JOIN LATERAL (SELECT semantic.public_filter_native_json(e.repair_settlement::jsonb) AS evidence OFFSET 0) settled$before$)) <> 2 THEN
    RAISE EXCEPTION 'Unexpected mixed settlement read';
  END IF;
  EXECUTE replace(definition,$before$JOIN LATERAL (SELECT semantic.public_filter_native_json(e.repair_settlement::jsonb) AS evidence OFFSET 0) settled$before$,$after$JOIN LATERAL (SELECT coalesce(e.repair_settlement_native,semantic.public_filter_native_json(e.repair_settlement::jsonb)) AS evidence OFFSET 0) settled$after$);
END $migration$;

-- migrate:down
DO $migration$
DECLARE definition text := pg_get_functiondef('semantic.public_filter_mixed_physical_cut(text,text,uuid,uuid,text,boolean)'::regprocedure);
BEGIN
  IF cardinality(string_to_array(definition,$before$JOIN LATERAL (SELECT coalesce(e.repair_settlement_native,semantic.public_filter_native_json(e.repair_settlement::jsonb)) AS evidence OFFSET 0) settled$before$)) <> 2 THEN
    RAISE EXCEPTION 'Unexpected mixed settlement read';
  END IF;
  EXECUTE replace(definition,$before$JOIN LATERAL (SELECT coalesce(e.repair_settlement_native,semantic.public_filter_native_json(e.repair_settlement::jsonb)) AS evidence OFFSET 0) settled$before$,$after$JOIN LATERAL (SELECT semantic.public_filter_native_json(e.repair_settlement::jsonb) AS evidence OFFSET 0) settled$after$);
END $migration$;
