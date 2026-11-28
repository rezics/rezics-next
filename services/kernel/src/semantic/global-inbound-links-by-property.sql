-- Global has one ordered layer, so a keyset range can stop at the page sentinel.
SELECT links.property, links.statement_id::text AS statement, links.order_key,
       links.source_subject_id::text AS subject, links.source_type AS type
FROM semantic.inbound_link AS links
WHERE links.route = :route::integer AND links.subject_id = :subject_id::uuid
  AND links.context_id = '00000000-0000-8000-8000-000000000000'::uuid
  AND links.present
  AND links.property = :property::text AND links.filter_value = :filter_value::uuid
  AND (links.order_key, links.source_subject_id, links.statement_id) >
      (:after_order::text COLLATE "C", :after_source::uuid, :after_statement::uuid)
ORDER BY links.order_key, links.source_subject_id, links.statement_id
LIMIT :page_limit::integer;
