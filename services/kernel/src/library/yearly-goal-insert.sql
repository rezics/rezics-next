INSERT INTO library.yearly_completion_goal (route, account_id, year, metric, target, revision)
VALUES (:route::integer, :account_id::uuid, :year::integer, :metric::text, :target::nullable(integer), 1)
ON CONFLICT (route, account_id, year, metric) DO NOTHING
RETURNING target, revision::text AS revision;
