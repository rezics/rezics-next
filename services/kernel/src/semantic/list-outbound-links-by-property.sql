-- Bound each present range before resolving ties. Retain skipped keys so a
-- private merge can stop even inside an entirely suppressed window.
WITH candidates AS (
  SELECT l.*, layer.priority
  FROM (VALUES ('00000000-0000-8000-8000-000000000000'::uuid, 0), (:context_id::uuid, 1)) layer(id, priority)
  CROSS JOIN LATERAL (
    SELECT links.property, links.order_key, links.target_subject_id, links.statement_id, links.slot_id,
           links.target_type, links.external, links.value, links.relation, links.suppressed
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
)
SELECT DISTINCT ON (order_key, target_subject_id, statement_id)
       property, statement_id::text AS statement, slot_id::text AS slot, order_key,
       NOT relation OR (priority = 1 AND suppressed) AS suppressed,
       NULLIF(target_subject_id, '00000000-0000-0000-0000-000000000000'::uuid)::text AS target,
       target_type AS type, external, value
FROM candidates
ORDER BY order_key, target_subject_id, statement_id, relation DESC, priority DESC
LIMIT :page_limit::integer;
