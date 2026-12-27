-- Each layer contributes at most one window in reverse index order. A Context
-- suppression consumes a scan slot so even an entirely hidden page can continue.
WITH candidates AS (
  SELECT links.order_key, links.target_subject_id, links.statement_id, links.slot_id,
         links.target_type, links.external, links.value, links.relation, links.suppressed, layer.priority
  FROM (VALUES ('00000000-0000-8000-8000-000000000000'::uuid, 0), (:context_id::uuid, 1)) layer(id, priority)
  CROSS JOIN LATERAL (
    SELECT l.order_key, l.target_subject_id, l.statement_id, l.slot_id,
           l.target_type, l.external, l.value, l.relation, l.suppressed
    FROM semantic.outbound_link l
    WHERE l.route = :route::integer AND l.subject_id = :subject_id::uuid
      AND l.context_id = layer.id AND l.present
      AND l.property = :property::text AND l.filter_value = :filter_value::uuid
      AND (l.order_key, l.target_subject_id, l.statement_id) <
          (:after_order::text COLLATE "C", :after_target::uuid, :after_statement::uuid)
    ORDER BY l.order_key DESC, l.target_subject_id DESC, l.statement_id DESC
    LIMIT :page_limit::integer
  ) links
  WHERE layer.priority = 0 OR layer.id <> '00000000-0000-8000-8000-000000000000'::uuid
)
SELECT DISTINCT ON (order_key, target_subject_id, statement_id)
       statement_id::text AS statement, slot_id::text AS slot, order_key, NOT relation OR (priority = 1 AND suppressed) AS suppressed,
       NULLIF(target_subject_id, '00000000-0000-0000-0000-000000000000'::uuid)::text AS target,
       target_type AS type, external, value
FROM candidates
ORDER BY order_key DESC, target_subject_id DESC, statement_id DESC, relation DESC, priority DESC
LIMIT :page_limit::integer;
