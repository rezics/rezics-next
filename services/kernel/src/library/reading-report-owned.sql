-- Adjacent eligible copies of the same stored Subject collapse across page boundaries.
SELECT subject_id AS subject, copy_id AS id, kind, status,
       CASE WHEN octet_length(status_profile_pin::text)<=1024 THEN status_profile_pin END AS pin
FROM library.copy
WHERE route=:route::integer AND account_id=:account_id::uuid AND deletion_id IS NULL
  AND (subject_id,copy_id) > (:subject::uuid,:id::uuid)
ORDER BY subject_id,copy_id LIMIT :cap::integer;
