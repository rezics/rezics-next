DELETE FROM library.reading_day
WHERE route = :route::integer AND account_id = :account_id::uuid
  AND day = :day::text::date AND revision = :revision::uuid
RETURNING revision;
