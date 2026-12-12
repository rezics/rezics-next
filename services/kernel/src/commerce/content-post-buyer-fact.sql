-- One current buyer-home snapshot for this exact routed Post and action.
-- Keep the home and account visible when the lateral entitlement seek is empty.
SELECT p.write_state AS "homeState", a.route AS "buyerRoute", a.account_id AS "buyerId",
       e.route, e.entitlement_id AS id, e.account_id AS "accountId", e.order_id AS "orderId",
       e.offer_id AS "offerId", e.target_subject_id AS "targetSubjectId", e.granted_at::text AS "grantedAt",
       e.revoked_at::text AS "revokedAt", e.revoke_reason AS "revokeReason", e.revision, e.content_post::text AS "contentPost"
FROM core.partition p
LEFT JOIN access.account a ON p.write_state = 'active'
  AND a.route = :route AND a.account_id = :account_id
  AND a.state = 'active' AND NOT a.authn_fenced AND a.minimum_authn_epoch >= 1
  AND isfinite(a.created_at)
  AND (extract(epoch FROM a.created_at) * 1000)::double precision <= :at_ms::double precision
LEFT JOIN LATERAL (
  SELECT route, entitlement_id, account_id, order_id, offer_id, target_subject_id,
         granted_at, revoked_at, revoke_reason, revision, content_post
  FROM commerce.entitlement
  WHERE route = a.route AND account_id = a.account_id
    AND content_post IS NOT NULL AND revoked_at IS NULL AND revoke_reason IS NULL
    AND content_post->'benefit' = :benefit::text::jsonb
    AND content_post->'benefit'->>'kind' = 'content-post'
    AND content_post->'benefit'->>'resourceType' = 'content.post'
    AND content_post->'benefit'->>'action' = 'post:read'
    AND content_post->'benefit'->'resource'->>'route' = :post_route
    AND content_post->'benefit'->'resource'->>'id' = :post_id
  ORDER BY entitlement_id LIMIT 2
) e ON true
WHERE p.partition_no = :partition_no;
