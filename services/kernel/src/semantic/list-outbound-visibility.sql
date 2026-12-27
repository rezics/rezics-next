-- Traverse every membership, including withdrawals. Mutable display keys and
-- endpoints cannot advance this cursor. The last row is only a lookahead.
SELECT l.route, l.subject_id::text, l.context_id::text, l.property, l.filter_value::text,
       l.statement_id::text, l.slot_id::text, l.present, l.suppressed, l.relation,
       NULLIF(l.target_subject_id, '00000000-0000-0000-0000-000000000000'::uuid)::text AS target,
       l.character_target::text, l.external, l.value, l.order_key, l.outbound_order,
       l.source_type, l.source_order_key, l.source_revision, l.source_security_revision::text,
       l.source_key_revision, l.target_revision, l.target_type
FROM semantic.outbound_link l
WHERE l.route = :route::integer AND l.subject_id = :subject_id::uuid
  AND (l.context_id, l.property, l.filter_value, l.statement_id) >
      (:after_context::uuid, :after_property::text, :after_filter::uuid, :after_statement::uuid)
ORDER BY l.context_id, l.property, l.filter_value, l.statement_id
LIMIT 101;
