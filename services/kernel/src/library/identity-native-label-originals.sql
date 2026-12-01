-- The native primary-key range retains raw Label structure separately from an actual occurrence ID.
SELECT subject_id::text AS "storedSubjectId", label_id::text AS "factId",
       assignment_id::text AS "assignmentId", deleted_at IS NOT NULL AS deleted
FROM library.label_assignment
WHERE route = :route AND account_id = :account_id
  AND (subject_id, label_id) > (
    COALESCE(:after_subject::nullable(uuid), '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(:after_fact::nullable(uuid), '00000000-0000-0000-0000-000000000000'::uuid)
  )
ORDER BY subject_id, label_id
LIMIT :limit;
