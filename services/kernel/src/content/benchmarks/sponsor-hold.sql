-- The INSERT predicate covers a first call. Under contention PostgreSQL checks
-- the conflict predicate against the current locked balance.
INSERT INTO content.benchmark_sponsor_day AS d
  (scope_id,day,calls,held,held_pico_usd)
SELECT :scope::uuid,:day::text::date,1,1,:maximum::text::numeric
WHERE :cap::nullable(text) IS NULL OR :maximum::text::numeric <= :cap::nullable(text)::numeric
ON CONFLICT (scope_id,day) DO UPDATE SET
  calls=d.calls+1,held=d.held+1,held_pico_usd=d.held_pico_usd+excluded.held_pico_usd
WHERE :cap::nullable(text) IS NULL
   OR d.cost_pico_usd+d.held_pico_usd+excluded.held_pico_usd <= :cap::nullable(text)::numeric;
