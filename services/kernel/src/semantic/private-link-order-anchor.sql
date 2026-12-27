SELECT CASE WHEN :property::text = '' THEN d.property COLLATE "C"
            WHEN :inbound::boolean THEN d.source_order_key ELSE d.target_order_key END AS order_key
FROM semantic.statement_disclosure d
WHERE d.route = :route::integer AND d.candidate_id = :candidate_id::uuid
  AND d.subject_id = :subject_id::uuid AND d.target_id = :target_id::uuid AND (:property::text = '' OR d.property = :property::text)
  AND NOT d.disclosed AND (:moderator::boolean OR d.account_id = :account_id::uuid)
LIMIT 1;
