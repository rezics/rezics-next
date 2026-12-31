-- One receiver range. A missing or withdrawn candidate still consumes its place in the raw page.
SELECT property, statement_id::text AS statement, source_subject_id::text AS subject, source_type AS type,
       COALESCE(arrival_position::text, '') AS position
FROM semantic.inbound_link
WHERE route = :route::integer AND subject_id = :subject_id::uuid AND property = :property::text
  AND present AND NOT suppressed AND arrival_position IS NOT NULL
  AND context_id = '00000000-0000-8000-8000-000000000000' AND filter_value = '00000000-0000-0000-0000-000000000000'
  AND arrival_epoch = :epoch::integer AND arrival_position <= :through::bigint
  AND (arrival_position, source_subject_id, statement_id) >
      (:after_position::bigint, :after_source::uuid, :after_statement::uuid)
ORDER BY arrival_position, source_subject_id, statement_id
LIMIT :page_limit::integer;
