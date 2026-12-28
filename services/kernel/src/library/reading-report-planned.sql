-- Inspect the accepting role after the source window. Never assume one release's state spelling.
SELECT subject_id AS subject, state, CASE WHEN octet_length(library_profile_pin::text)<=1024 THEN library_profile_pin END AS pin
FROM library.entry
WHERE route=:route::integer AND account_id=:account_id::uuid AND subject_id>:subject::uuid
ORDER BY subject_id LIMIT :cap::integer;
