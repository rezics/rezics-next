-- A long sort key may no longer fit in the nested chapter checkpoint.
-- Recover only the exact tuple. The caller requires the original digest.
(
  SELECT l.order_key FROM semantic.inbound_link l
  WHERE :inbound::boolean AND :property::text <> '' AND l.route = :route::integer AND l.subject_id = :subject_id::uuid
    AND l.context_id IN ('00000000-0000-8000-8000-000000000000'::uuid, :context_id::uuid)
    AND l.property = :property::text AND l.filter_value = :filter_value::uuid AND l.present
    AND l.source_subject_id = :other::uuid AND l.statement_id = :statement::uuid
  LIMIT 2
) UNION ALL (
  SELECT l.order_key FROM semantic.outbound_link l
  WHERE NOT :inbound::boolean AND l.route = :route::integer AND l.subject_id = :subject_id::uuid
    AND l.context_id IN ('00000000-0000-8000-8000-000000000000'::uuid, :context_id::uuid)
    AND l.property = :property::text AND l.filter_value = :filter_value::uuid AND l.present
    AND l.target_subject_id = :other::uuid AND l.statement_id = :statement::uuid
  LIMIT 2
) UNION ALL (
  -- The cross-property tuple has no separate order key. Use its unique
  -- physical locator to recover a long property without searching a holder.
  SELECT l.property COLLATE "C" AS order_key FROM semantic.inbound_link l
  WHERE :inbound::boolean AND :property::text = '' AND l.route = :route::integer
    AND l.erasure_key = :locator::text::bigint AND l.subject_id = :subject_id::uuid
    AND l.context_id IN ('00000000-0000-8000-8000-000000000000'::uuid, :context_id::uuid)
    AND l.filter_value = :filter_value::uuid AND l.present
    AND l.source_subject_id = :other::uuid AND l.statement_id = :statement::uuid
);
