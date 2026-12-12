-- The ordinary Global first-page keyset, including its strict lower bound.
-- Only a seek with no present row yields its property as proof.
SELECT wanted.property
FROM unnest(:properties::text[]) AS wanted(property)
LEFT JOIN LATERAL (
  SELECT TRUE AS found
  FROM semantic.inbound_link AS links
  WHERE links.route = :route::integer AND links.subject_id = :subject_id::uuid
    AND links.context_id = :context_id::uuid AND links.present
    AND links.property = wanted.property AND links.filter_value = :filter_value::uuid
    AND (links.order_key, links.source_subject_id, links.statement_id) >
        (:after_order::text COLLATE "C", :after_source::uuid, :after_statement::uuid)
  ORDER BY links.order_key, links.source_subject_id, links.statement_id
  LIMIT 1
) AS probe ON TRUE
WHERE probe.found IS NULL;
