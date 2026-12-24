SELECT subject_id AS "subjectId", incarnation_id AS "incarnationId", state, audience, revision,
       CASE WHEN :include_book_completion::boolean THEN library_profile_pin END AS "profilePin"
FROM library.entry
WHERE route = :route AND account_id = :account_id AND subject_id = ANY(:subject_ids::uuid[]);
