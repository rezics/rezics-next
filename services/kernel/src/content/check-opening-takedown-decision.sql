SELECT EXISTS (
  SELECT 1
  FROM content.moderation_decision d
  WHERE d.route = :route::integer AND d.target_kind = 'post' AND d.target_id = :post_id::uuid
    AND d.security_revision = :security_revision::bigint AND d.revision_id IS NULL
    AND d.action = 'takedown' AND d.recorded_transaction_id = :transaction_id::uuid
) AS found
LIMIT 1;
