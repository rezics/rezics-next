SELECT subject_id AS "subjectId", state, audience, library_profile_pin->>'profileId' AS "profileId",
       revision, incarnation_id AS "incarnationId"
FROM library.entry
WHERE route = :route::integer AND account_id = :account_id::uuid
  AND subject_id > :after_subject::uuid;
