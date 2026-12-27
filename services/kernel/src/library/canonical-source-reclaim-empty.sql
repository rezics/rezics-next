DELETE FROM library.canonical_source_generation g
WHERE (g.route,g.collection_id,g.generation)=(:route::integer,:collection_id::uuid,:generation::uuid)
  AND g.state='abandoned' AND g.version=:version::text::bigint+1
  AND NOT EXISTS (SELECT 1 FROM library.canonical_source_reference r
    WHERE (r.route,r.collection_id,r.generation)=(g.route,g.collection_id,g.generation));
