WITH candidates AS MATERIALIZED (
  SELECT route, account_id, subject_id
  FROM library.owner_member_index
  WHERE route = :route::integer AND account_id = :account_id::uuid AND subject_id > :after_subject::uuid
  ORDER BY subject_id LIMIT 21
)
SELECT c.subject_id AS "subjectId", entry.state, COALESCE(entry.audience, 'private') AS audience,
       entry.revision, entry.incarnation_id AS "incarnationId"
FROM candidates c LEFT JOIN library.entry AS entry USING (route, account_id, subject_id)
ORDER BY c.subject_id;
