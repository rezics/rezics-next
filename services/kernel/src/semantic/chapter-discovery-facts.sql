-- Seek one selected property per chapter. A holder appearance must have the
-- chapter as its filter value. Recheck its exact qualifier in the native fact.
SELECT wanted.subject_id::text AS subject, wanted.property, hits.statement_id::text AS statement
FROM jsonb_to_recordset(:requests::jsonb)
  AS wanted(route integer,subject_id uuid,property text,filter_value uuid)
CROSS JOIN unnest(:contexts::uuid[]) AS layer(id)
CROSS JOIN LATERAL (
  SELECT l.statement_id
  FROM semantic.outbound_link l
  WHERE l.route=wanted.route AND l.subject_id=wanted.subject_id
    AND l.property=wanted.property AND l.context_id=layer.id AND l.present AND l.relation
    AND l.filter_value=wanted.filter_value
  ORDER BY l.order_key,l.target_subject_id,l.statement_id
  LIMIT :per_property::integer
) hits
LIMIT :page_limit::integer;
