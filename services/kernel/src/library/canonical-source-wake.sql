-- A full store may still contain a predecessor the existing worker can
-- reclaim. One plan per generation FK bounds all three prefixes at two.
-- Only the worker can verify and release custody.
WITH scopes AS MATERIALIZED (
  SELECT source_fence, identity, capture_id, committed_revision
  FROM library.canonical_source_scope
  WHERE NOT detached AND (route,collection_id)=(:route::integer,:collection_id::uuid)
  ORDER BY source_fence LIMIT 2
), generations AS MATERIALIZED (
  SELECT generation, state, COALESCE(serving_basis,basis) AS basis, source_exhausted
  FROM library.canonical_source_generation
  WHERE (route,collection_id)=(:route::integer,:collection_id::uuid)
  ORDER BY generation LIMIT 2
), plans AS MATERIALIZED (
  SELECT generation, old_head, source_identity
  FROM library.identity_scope_plan
  WHERE (route,collection_id)=(:route::integer,:collection_id::uuid)
  ORDER BY generation LIMIT 2
)
SELECT g.basis AS published, i.capture_id::text AS "captureId", i.revision::text AS revision,
       s.committed_revision::text AS committed
FROM library.collection c
JOIN core.partition p ON p.partition_no=(c.route >> 4)
JOIN access.account a ON (a.route,a.account_id)=(c.route,c.curator_account_id)
LEFT JOIN library.canonical_source_head h ON (h.route,h.collection_id)=(c.route,c.collection_id)
LEFT JOIN generations g ON g.generation=h.generation
LEFT JOIN scopes s ON s.source_fence=:source_fence::text
LEFT JOIN semantic.identity_scope_summary i
  ON (i.partition_no,i.source_key,i.scope_id)=(p.partition_no,:source_key::text,:scope_id::text)
WHERE (c.route,c.collection_id,c.curator_account_id)=(:route::integer,:collection_id::uuid,:owner_id::uuid)
  AND c.state='active' AND c.membership_kind='curated' AND c.builtin_kind IS NULL
  AND c.visibility=:visibility AND c.member_count>=:raw_limit::integer
  AND c.source_generation=:source_generation::text::bigint AND c.revision=:revision
  AND c.collection_id::text || ':' || extract(epoch FROM c.created_at)::text=:incarnation::text
  AND p.write_state='active' AND p.moved_to IS NULL AND p.epoch=:epoch
  AND a.state='active' AND NOT a.authn_fenced
  AND (s.source_fence IS NULL OR s.identity=:identity::jsonb)
  AND (h.generation IS NULL OR (g.state='complete' AND g.source_exhausted))
  AND (i.active IS NULL OR i.active=0)
  AND NOT EXISTS (SELECT 1 FROM semantic.identity_scope_consumer_fence f
    WHERE (f.partition_no,f.source_key,f.scope_id)=(p.partition_no,:source_key::text,:scope_id::text))
  -- For an unchanged source only a known newer identity cut justifies waking.
  AND (h.generation IS NULL OR g.basis->>'sourceFence'<>:source_fence::text OR (
    i.source=jsonb_build_object('kind','library','identity',s.identity)
    AND i.capture_id=s.capture_id AND i.state IN ('ready','repair')
    AND i.revision>=s.committed_revision))
  AND (s.source_fence IS NOT NULL OR (SELECT count(*) FROM scopes)<2 OR EXISTS (
    SELECT 1 FROM scopes b
    WHERE b.source_fence<>:source_fence::text AND b.identity->>'scope'='curated'
      AND NOT EXISTS (SELECT 1 FROM plans t WHERE t.source_identity=b.identity)))
  AND ((SELECT count(*) FROM generations)<2 OR EXISTS (
    SELECT 1 FROM generations b
    WHERE b.generation IS DISTINCT FROM h.generation AND b.basis->'authority'->>'kind'='curated'
      AND NOT (b.basis ? 'identityPlan')
      AND NOT EXISTS (SELECT 1 FROM plans t WHERE b.generation IN (t.generation,t.old_head))))
  AND NOT EXISTS (SELECT 1 FROM generations b WHERE b.state='working' AND b.basis ? 'identityPlan')
LIMIT 1 FOR SHARE OF c,p,a;
