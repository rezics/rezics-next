-- Return the raw frontier including suppressions. The caller owns both
-- the candidate budget and the last key consumed across private inputs.
WITH candidates AS (
  SELECT l.*, layer.priority
  FROM (VALUES ('00000000-0000-8000-8000-000000000000'::uuid, 0), (:context_id::uuid, 1)) layer(id, priority)
  CROSS JOIN LATERAL (
    SELECT links.property, links.order_key, links.source_subject_id, links.statement_id,
           links.source_type, links.suppressed
    FROM semantic.inbound_link links
    WHERE links.route = :route::integer AND links.subject_id = :subject_id::uuid
      AND links.context_id = layer.id AND links.present
      AND links.property = :property::text AND links.filter_value = :filter_value::uuid
      AND (links.order_key, links.source_subject_id, links.statement_id) >
          (:after_order::text COLLATE "C", :after_source::uuid, :after_statement::uuid)
    ORDER BY links.order_key, links.source_subject_id, links.statement_id
    LIMIT :page_limit::integer
  ) l
  WHERE layer.priority = 0 OR layer.id <> '00000000-0000-8000-8000-000000000000'::uuid
)
SELECT DISTINCT ON (order_key, source_subject_id, statement_id)
       property, source_subject_id::text AS subject, statement_id::text AS statement, source_type AS type,
       order_key, priority = 1 AND suppressed AS suppressed
FROM candidates
ORDER BY order_key, source_subject_id, statement_id, priority DESC
LIMIT :page_limit::integer;
