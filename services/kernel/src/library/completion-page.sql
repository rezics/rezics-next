-- Limit each indexed arm before merging, including the one-row lookahead.
WITH candidates AS MATERIALIZED (
  (SELECT 'entry'::text AS kind, subject_id, completion_seq
   FROM library.entry
   WHERE route = :route::integer AND account_id = :account_id::uuid AND state = 'completed'
     AND completion_seq > :after::bigint AND completion_seq <= :through::bigint
   ORDER BY completion_seq LIMIT :page_limit::integer)
  UNION ALL
  (SELECT 'session'::text AS kind, subject_id, completion_seq
   FROM library.progress_session
   WHERE route = :route::integer AND account_id = :account_id::uuid AND state = 'completed'
     AND completion_seq > :after::bigint AND completion_seq <= :through::bigint
   ORDER BY completion_seq LIMIT :page_limit::integer)
)
SELECT kind, subject_id::text AS "subjectId", COALESCE(completion_seq::text, '') AS position
FROM candidates
ORDER BY completion_seq LIMIT :page_limit::integer;
