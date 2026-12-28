UPDATE library.reading_day
SET day = :new_day::text::date, revision = :new_revision::uuid
WHERE route = :route::integer AND account_id = :account_id::uuid
  AND day = :day::text::date AND revision = :revision::uuid
RETURNING revision;
