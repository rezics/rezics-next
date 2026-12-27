-- The original binding survives for retained release. Only its active index entry turns over.
UPDATE library.canonical_source_scope s SET detached=true
WHERE (s.route,s.collection_id,s.source_fence)=(:route::integer,:collection_id::uuid,:fence::text)
  AND NOT s.detached AND s.identity=:identity::jsonb
  AND s.frontier IS NOT DISTINCT FROM :frontier::nullable(jsonb)
  AND s.capture_id IS NOT DISTINCT FROM :capture::nullable(uuid)
  AND s.committed_revision IS NOT DISTINCT FROM :revision::nullable(text)::bigint
  AND NOT EXISTS (SELECT 1 FROM library.canonical_source_generation g
    WHERE (g.route,g.collection_id)=(s.route,s.collection_id) AND g.basis->>'sourceFence'=s.source_fence);
