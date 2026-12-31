-- One waiting walk may hold a vertex. Ordinary writes invalidate it and never wait on the lease.
INSERT INTO semantic.follows_vertex AS v (vertex, revision, scan_id)
SELECT vertex, revision, :scan_id::uuid
FROM jsonb_to_recordset(:versions::jsonb) AS x(vertex uuid, revision bigint) ORDER BY vertex
ON CONFLICT (vertex) DO UPDATE SET scan_id = EXCLUDED.scan_id
WHERE v.revision = EXCLUDED.revision AND (
  v.scan_id IS NULL OR v.scan_id = EXCLUDED.scan_id OR NOT EXISTS (
    SELECT 1 FROM semantic.follows_scan active WHERE active.scan_id = v.scan_id AND active.expires > now()
  )
)
RETURNING vertex::text AS vertex;
