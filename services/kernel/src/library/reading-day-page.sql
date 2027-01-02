SELECT to_char(day,'YYYY-MM-DD') AS day, revision
FROM library.reading_day d
WHERE route=:route::integer AND account_id=:account_id::uuid AND day>:after_day::text::date
ORDER BY d.day LIMIT :cap::integer;
