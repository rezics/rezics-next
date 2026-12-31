-- Recover only physical, non-null parties under this exact account barrier.
-- Each arm is an account-leading seek. The page survives a lost reply after
-- clearing a party but before the home records its retention deadline.
WITH staged AS (
  UPDATE content.account_erasure_progress p
  SET party_page=coalesce(p.party_page, (
    SELECT jsonb_agg(keys) FROM (
      SELECT DISTINCT kind,owner_route,owner_id,due_at FROM (
        (SELECT 'appellant'::text AS kind,route AS owner_route,appeal_id AS owner_id,(created_at)::text AS due_at
         FROM content.moderation_appeal
         WHERE appellant_account_id=:account_id::uuid ORDER BY route,appeal_id LIMIT 50)
        UNION ALL
        (SELECT 'resolver'::text AS kind,route AS owner_route,appeal_id AS owner_id,(resolved_at)::text AS due_at
         FROM content.moderation_appeal
         WHERE resolver_account_id=:account_id::uuid ORDER BY route,appeal_id LIMIT 50)
        UNION ALL
        (SELECT 'decision'::text AS kind,route AS owner_route,decision_id AS owner_id,(decided_at+interval '183 days')::text AS due_at
         FROM content.moderation_decision
         WHERE decider_account_id=:account_id::uuid ORDER BY route,decision_id LIMIT 50)
        UNION ALL
        (SELECT 'operation'::text AS kind,route AS owner_route,operation_id AS owner_id,(requested_at)::text AS due_at
         FROM content.operation
         WHERE initiator_account_id=:account_id::uuid ORDER BY route,operation_id LIMIT 50)
        UNION ALL
        (SELECT 'operation'::text AS kind,route AS owner_route,operation_id AS owner_id,(requested_at)::text AS due_at
         FROM content.operation
         WHERE author_account_id=:account_id::uuid ORDER BY route,operation_id LIMIT 50)
        UNION ALL
        (SELECT 'operation'::text AS kind,route AS owner_route,operation_id AS owner_id,(requested_at)::text AS due_at
         FROM content.operation
         WHERE actor_account_id=:account_id::uuid ORDER BY route,operation_id LIMIT 50)
        UNION ALL
        (SELECT 'operation'::text AS kind,route AS owner_route,operation_id AS owner_id,(requested_at)::text AS due_at
         FROM content.operation
         WHERE original_operator_account_id=:account_id::uuid ORDER BY route,operation_id LIMIT 50)
        UNION ALL
        (SELECT 'operation'::text AS kind,route AS owner_route,operation_id AS owner_id,(requested_at)::text AS due_at
         FROM content.operation
         WHERE split_part(actor_requested_by, ':'::text, 4)=:account_id::uuid::text ORDER BY route,operation_id LIMIT 50)
      ) source ORDER BY kind,owner_route,owner_id,due_at LIMIT 50
    ) keys
  ))
  FROM access.erasure e,access.account a,core.partition_coverage placement
  WHERE p.route=:route::integer AND p.account_id=:account_id::uuid AND p.phase='moderation'
    AND (e.route,e.account_id,e.at)=(p.route,p.account_id,p.erased_at) AND e.version=1
    AND a.route=p.route AND a.account_id=p.account_id AND a.state='deleted' AND a.authn_fenced
    AND placement.singleton AND placement.ready
  RETURNING p.party_page
)
SELECT entry->>'kind' AS kind,entry->>'due_at' AS due_at,
       (entry->>'owner_route')::integer AS owner_route,entry->>'owner_id' AS owner_id
FROM staged CROSS JOIN LATERAL jsonb_array_elements(staged.party_page) entry;
