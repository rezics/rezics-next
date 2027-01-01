-- The other mirror may have committed before the reverse path existed.
-- A type can change independently while the public date stays put.
WITH clocks AS MATERIALIZED (
  SELECT COALESCE((SELECT link_date_version FROM semantic.subject_page_publication
                   WHERE route=:holder_route::integer AND subject_id=:holder::uuid),0) AS holder,
         COALESCE((SELECT link_date_version FROM semantic.subject_page_publication
                   WHERE route=:target_route::integer AND subject_id=:target::uuid),0) AS target,
         (SELECT type FROM semantic.subject
          WHERE route=:holder_route::integer AND subject_id=:holder::uuid AND visibility='visible') AS holder_type,
         (SELECT type FROM semantic.subject
          WHERE route=:target_route::integer AND subject_id=:target::uuid AND visibility='visible') AS target_type
), checks AS (
  SELECT 'inbound'::text AS side,
         l.source_date_version < clocks.holder OR l.source_type <> clocks.holder_type AS refresh_holder,
         false AS refresh_target
  FROM semantic.inbound_link l CROSS JOIN clocks
  WHERE l.route=:target_route::integer AND l.subject_id=:target::uuid AND l.source_subject_id=:holder::uuid
    AND l.context_id=:context_id::uuid AND l.property=:property::text AND l.filter_value=:filter_value::uuid
    AND l.statement_id=:statement_id::uuid AND l.present AND l.outbound_order='date'
    AND l.source_revision=:revision::integer AND l.source_security_revision=:security::bigint
    AND l.suppressed=:suppressed::boolean
  UNION ALL
  SELECT 'outbound'::text, l.source_date_version < clocks.holder OR l.source_type <> clocks.holder_type,
         (l.target_date_version < clocks.target OR l.target_type <> clocks.target_type) AND
         l.target_subject_id <> '00000000-0000-0000-0000-000000000000'::uuid
  FROM semantic.outbound_link l CROSS JOIN clocks
  WHERE l.route=:holder_route::integer AND l.subject_id=:holder::uuid AND l.target_subject_id=:target::uuid
    AND l.context_id=:context_id::uuid AND l.property=:property::text AND l.filter_value=:filter_value::uuid
    AND l.statement_id=:statement_id::uuid AND l.present AND l.relation AND l.outbound_order='date'
    AND l.source_revision=:revision::integer AND l.source_security_revision=:security::bigint
    AND l.suppressed=:suppressed::boolean
)
SELECT checks.*, v.recheck IS TRUE AS recheck_search
FROM checks
LEFT JOIN LATERAL (
  SELECT true AS recheck FROM semantic.subject
  WHERE route=:target_route::integer AND subject_id=:target::uuid AND security_revision > 0
    AND checks.side='inbound' AND :context_id::uuid='00000000-0000-8000-8000-000000000000'::uuid
    AND :filter_value::uuid='00000000-0000-0000-0000-000000000000'::uuid
  LIMIT 1
) v ON true
WHERE refresh_holder OR refresh_target OR v.recheck IS TRUE;
