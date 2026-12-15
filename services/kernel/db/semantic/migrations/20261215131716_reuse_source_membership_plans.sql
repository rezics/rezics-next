-- migrate:up
-- A home and transaction locate a single immutable set. Its small opening
-- and the indexed path prove the same membership for successive originals.
ALTER FUNCTION semantic.seal_record_source_set(integer,uuid,integer) SET plan_cache_mode = force_generic_plan;
ALTER FUNCTION semantic.guard_record_source_set() SET plan_cache_mode = force_generic_plan;

-- migrate:down
ALTER FUNCTION semantic.guard_record_source_set() RESET plan_cache_mode;
ALTER FUNCTION semantic.seal_record_source_set(integer,uuid,integer) RESET plan_cache_mode;
