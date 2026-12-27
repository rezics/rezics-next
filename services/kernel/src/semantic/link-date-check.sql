-- The other mirror may have committed before the reverse path existed.
-- Both directions use this same two-address probe after their own commit.
WITH clocks AS MATERIALIZED (
  SELECT COALESCE((SELECT link_date_version FROM semantic.subject_page_publication
                   WHERE route=:holder_route::integer AND subject_id=:holder::uuid),0) AS holder,
         COALESCE((SELECT link_date_version FROM semantic.subject_page_publication
                   WHERE route=:target_route::integer AND subject_id=:target::uuid),0) AS target
)
SELECT 'inbound'::text AS side, true AS refresh_holder, false AS refresh_target
FROM semantic.inbound_link l CROSS JOIN clocks
WHERE l.route=:target_route::integer AND l.subject_id=:target::uuid AND l.source_subject_id=:holder::uuid
  AND l.context_id=:context_id::uuid AND l.property=:property::text AND l.filter_value=:filter_value::uuid
  AND l.statement_id=:statement_id::uuid AND l.present AND l.outbound_order='date'
  AND l.source_revision=:revision::integer AND l.source_security_revision=:security::bigint
  AND l.suppressed=:suppressed::boolean AND l.source_date_version < clocks.holder
UNION ALL
SELECT 'outbound'::text, l.source_date_version < clocks.holder, l.target_date_version < clocks.target AND
       l.target_subject_id <> '00000000-0000-0000-0000-000000000000'::uuid
FROM semantic.outbound_link l CROSS JOIN clocks
WHERE l.route=:holder_route::integer AND l.subject_id=:holder::uuid AND l.target_subject_id=:target::uuid
  AND l.context_id=:context_id::uuid AND l.property=:property::text AND l.filter_value=:filter_value::uuid
  AND l.statement_id=:statement_id::uuid AND l.present AND l.relation AND l.outbound_order='date'
  AND l.source_revision=:revision::integer AND l.source_security_revision=:security::bigint
  AND l.suppressed=:suppressed::boolean AND (l.source_date_version < clocks.holder OR
      (l.target_date_version < clocks.target AND l.target_subject_id <> '00000000-0000-0000-0000-000000000000'::uuid));
