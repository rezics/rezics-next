-- Only the immutable releases used on this work can contribute a state meaning.
SELECT DISTINCT library_profile_pin->>'releaseDigest' AS digest
FROM library.entry
WHERE subject_id = :subject_id::uuid AND audience = 'public'
  AND library_profile_pin->>'provenance' = 'profile'
  AND library_profile_pin->>'acceptingType' = :work_type::text
ORDER BY digest;
