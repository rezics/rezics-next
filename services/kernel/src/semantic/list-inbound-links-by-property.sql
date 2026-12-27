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
), winners AS (
  SELECT DISTINCT ON (order_key, source_subject_id, statement_id) *
  FROM candidates
  ORDER BY order_key, source_subject_id, statement_id, priority DESC
  LIMIT :page_limit::integer
)
-- A key refresh can move Global before its Context copy. Check membership
-- only after the merged limit. Keep both positions in the raw frontier.
SELECT w.property, w.source_subject_id::text AS subject, w.statement_id::text AS statement, w.source_type AS type,
       w.order_key,
       CASE
         WHEN w.priority = 1 THEN w.suppressed
         WHEN :mutable_order::boolean AND :context_id::uuid <> '00000000-0000-8000-8000-000000000000'::uuid
         THEN COALESCE((
           SELECT c.present
           FROM semantic.inbound_link c
           WHERE c.route = :route::integer AND c.subject_id = :subject_id::uuid
             AND c.context_id = :context_id::uuid AND c.property = :property::text
             AND c.source_subject_id = w.source_subject_id AND c.statement_id = w.statement_id
             AND c.filter_value = :filter_value::uuid
         ), false)
         ELSE false
       END AS suppressed
FROM winners w
ORDER BY w.order_key, w.source_subject_id, w.statement_id;
