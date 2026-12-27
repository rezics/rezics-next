-- The canonical producer and Semantic's current scoped observation must agree,
-- including on an empty range. A request transaction also locks this exact cut.
SELECT h.generation::text AS generation, COALESCE(g.serving_basis,g.basis) AS basis,
       s.capture_id::text AS "captureId", s.committed_revision::text AS "committedRevision",
       a.membership_inverse_complete AND NOT EXISTS (
         SELECT 1 FROM access.membership_inverse m WHERE (m.route,m.account_id)=(a.route,a.account_id)
       ) AS "emptyInverse"
FROM library.collection c
JOIN core.partition p ON p.partition_no=(c.route >> 4)
JOIN access.account a ON (a.route,a.account_id)=(c.route,c.curator_account_id)
JOIN library.canonical_source_head h ON (h.route,h.collection_id)=(c.route,c.collection_id)
JOIN library.canonical_source_generation g
  ON (g.route,g.collection_id,g.generation)=(h.route,h.collection_id,h.generation)
JOIN library.canonical_source_scope s
  ON (s.route,s.collection_id,s.source_fence)=(c.route,c.collection_id,:source_fence::text)
JOIN semantic.identity_scope_summary i
  ON (i.partition_no,i.source_key,i.scope_id)=(p.partition_no,:source_key::text,:scope_id::text)
WHERE (c.route,c.collection_id,c.curator_account_id)=(:route::integer,:collection_id::uuid,:owner_id::uuid)
  AND c.state='active' AND c.membership_kind='curated' AND c.visibility=:visibility
  AND c.source_generation=:source_generation::text::bigint AND c.revision=:revision
  AND c.collection_id::text || ':' || extract(epoch FROM c.created_at)::text=:incarnation::text
  AND p.write_state='active' AND p.moved_to IS NULL AND p.epoch=:epoch
  AND a.state='active' AND NOT a.authn_fenced
  AND g.state='complete' AND g.source_exhausted
  AND s.identity=:identity::jsonb
  AND i.source=jsonb_build_object('kind','library','identity',s.identity)
  AND i.capture_id=s.capture_id AND i.revision=s.committed_revision
  AND i.state='ready' AND i.active=0
  AND NOT EXISTS (SELECT 1 FROM semantic.identity_scope_consumer_fence f
    WHERE (f.partition_no,f.source_key,f.scope_id)=(i.partition_no,i.source_key,i.scope_id))
LIMIT 1;
