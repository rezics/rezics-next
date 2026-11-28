-- Global has one ordered layer, so a keyset range can stop at the page sentinel.
SELECT links.property, links.statement_id::text AS statement, links.order_key,
       links.slot_id::text AS slot,
       NULLIF(links.target_subject_id, '00000000-0000-0000-0000-000000000000'::uuid)::text AS target,
       links.target_type AS type, links.external, links.value
FROM semantic.outbound_link AS links
WHERE links.route = :route::integer AND links.subject_id = :subject_id::uuid
  AND links.context_id = '00000000-0000-8000-8000-000000000000'::uuid
  AND links.present AND links.relation
  AND links.property = :property::text AND links.filter_value = :filter_value::uuid
  AND (links.order_key, links.target_subject_id, links.statement_id) >
      (:after_order::text COLLATE "C", :after_target::uuid, :after_statement::uuid)
ORDER BY links.order_key, links.target_subject_id, links.statement_id
LIMIT :page_limit::integer;
