INSERT INTO library.reading_day (route, account_id, day, revision)
VALUES (:route::integer, :account_id::uuid, :day::text::date, :revision::uuid)
ON CONFLICT (route, account_id, day) DO NOTHING
RETURNING revision;
