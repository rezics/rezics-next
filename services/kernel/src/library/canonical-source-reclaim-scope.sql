DELETE FROM library.canonical_source_scope s
WHERE (s.route,s.collection_id,s.source_fence)=(:route::integer,:collection_id::uuid,:fence::text)
  AND NOT s.detached AND s.frontier IS NULL AND s.capture_id IS NULL AND s.committed_revision IS NULL
  AND NOT EXISTS (SELECT 1 FROM library.canonical_source_generation g
    WHERE (g.route,g.collection_id)=(s.route,s.collection_id) AND g.basis->>'sourceFence'=s.source_fence);
