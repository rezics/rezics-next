-- Same target in the same holder. The native re-read decides which distinct
-- statements still describe live placements, including across page boundaries.
SELECT wanted.subject_id::text AS subject, 'rezics:chapter'::text AS property,
       hits.statement_id::text AS statement
FROM jsonb_to_recordset(:requests::jsonb) AS wanted(route integer,subject_id uuid,chapter_id uuid)
CROSS JOIN LATERAL (
  SELECT l.statement_id
  FROM semantic.outbound_link l
  WHERE l.route=wanted.route AND l.subject_id=wanted.subject_id AND l.property='rezics:chapter'
    AND l.target_subject_id=wanted.chapter_id AND l.present AND l.relation
    AND l.context_id=ANY(:contexts::uuid[]) AND l.filter_value='00000000-0000-0000-0000-000000000000'::uuid
  LIMIT :per_property::integer
) hits
LIMIT :page_limit::integer;
