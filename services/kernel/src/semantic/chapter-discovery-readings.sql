-- Reading links are scalar statements. Only enumerate candidate locators
-- within the supplied chapter homes. The current statement reader owns adoption.
SELECT wanted.subject_id::text AS subject, 'rezics:hostedChapter'::text AS property,
       hits.candidate::text AS statement
FROM jsonb_to_recordset(:requests::jsonb) AS wanted(route integer,subject_id uuid)
CROSS JOIN LATERAL (
  (SELECT f.statement_id AS candidate
   FROM semantic.fact f
   WHERE f.route=wanted.route AND f.subject_id=wanted.subject_id
     AND f.kind='statement' AND NOT f.relation AND f.operation='assert'
     AND f.property='rezics:hostedChapter' AND f.statement_id IS NOT NULL
   LIMIT :per_property::integer)
  UNION ALL
  (SELECT c.candidate_id AS candidate FROM semantic.candidate c
   WHERE c.route=wanted.route AND c.subject_id=wanted.subject_id
     AND c.property='rezics:hostedChapter'
   LIMIT :per_property::integer)
) hits
LIMIT :page_limit::integer;
