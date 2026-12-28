SELECT subject_id AS subject,version_subject_id AS version, session_id AS id,
       CASE WHEN octet_length(library_profile_pin::text)<=1024 THEN library_profile_pin END AS pin
FROM library.progress_session
WHERE route=:route::integer AND account_id=:account_id::uuid AND state='abandoned'
  AND session_id>:id::uuid
ORDER BY session_id LIMIT :cap::integer;
