-- Bound each present range before resolving ties. Retain skipped keys so a
-- private merge can stop even inside an entirely suppressed window.
WITH candidates AS (
  SELECT l.*, layer.priority
  FROM (VALUES ('00000000-0000-8000-8000-000000000000'::uuid, 0), (:context_id::uuid, 1)) layer(id, priority)
  CROSS JOIN LATERAL (
    SELECT links.property, links.order_key, links.target_subject_id, links.statement_id, links.slot_id,
           links.target_type, links.external, links.value, links.relation, links.suppressed, links.outbound_order
    FROM semantic.outbound_link links
    WHERE links.route = :route::integer AND links.subject_id = :subject_id::uuid
      AND links.context_id = layer.id AND links.present
      AND links.property = :property::text AND links.filter_value = :filter_value::uuid
      AND (links.order_key, links.target_subject_id, links.statement_id) >
          (:after_order::text COLLATE "C", :after_target::uuid, :after_statement::uuid)
    ORDER BY links.order_key, links.target_subject_id, links.statement_id
    LIMIT :page_limit::integer
  ) l
  WHERE layer.priority = 0 OR layer.id <> '00000000-0000-8000-8000-000000000000'::uuid
), winners AS (
  SELECT DISTINCT ON (order_key, target_subject_id, statement_id) *
  FROM candidates
  ORDER BY order_key, target_subject_id, statement_id, relation DESC, priority DESC
  LIMIT :page_limit::integer
)
-- A key refresh can move Global before its Context copy. Check membership
-- only after the merged limit. Keep both positions in the raw frontier.
SELECT w.property, w.statement_id::text AS statement, w.slot_id::text AS slot, w.order_key,
       CASE
         WHEN NOT w.relation THEN true
         WHEN w.priority = 1 THEN w.suppressed
         WHEN w.outbound_order IN ('name', 'date')
           AND w.target_subject_id <> '00000000-0000-0000-0000-000000000000'::uuid
           AND :context_id::uuid <> '00000000-0000-8000-8000-000000000000'::uuid
         THEN COALESCE((
           SELECT c.present AND c.relation
           FROM semantic.outbound_link c
           WHERE c.route = :route::integer AND c.subject_id = :subject_id::uuid
             AND c.context_id = :context_id::uuid AND c.property = :property::text
             AND c.filter_value = :filter_value::uuid AND c.statement_id = w.statement_id
         ), false)
         ELSE false
       END AS suppressed,
       NULLIF(w.target_subject_id, '00000000-0000-0000-0000-000000000000'::uuid)::text AS target,
       w.target_type AS type, w.external, w.value
FROM winners w
ORDER BY w.order_key, w.target_subject_id, w.statement_id;
