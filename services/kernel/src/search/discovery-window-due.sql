-- A registration can serve many requests. Lease a bounded expiry prefix,
-- then qualify each request's independent, adopted cut. A slow or ambiguous
-- physical deletion cannot keep a younger observation at the head.
WITH due AS MATERIALIZED (
  SELECT o.partition_no,o.observation
  FROM search.public_filter_observation o
  WHERE o.partition_no=0 AND o.consumer_bootstrap=o.observation
    AND o.prepared_build IS NULL AND o.prepared_rows IS NULL
    AND o.stock_rank_execution IS NULL AND o.book_rank_copy_cut IS NULL
    AND search.discovery_window_prefix(o.queried)=:prefix::text
    AND greatest(o.expires_at,o.window_retry_after)<=:now_ms::bigint
  ORDER BY greatest(o.expires_at,o.window_retry_after),o.observation
  LIMIT 8 FOR UPDATE SKIP LOCKED
), leased AS (
  UPDATE search.public_filter_observation o SET window_retry_after=:retry_ms::bigint
  FROM due d WHERE (o.partition_no,o.observation)=(d.partition_no,d.observation)
  RETURNING o.partition_no,o.observation,o.registration,o.queried,o.covered,o.expires_at
)
SELECT o.observation,o.registration,o.queried,o.expires_at::text AS expires_at,
       r.consumer AS registered,b.consumer AS source,o.covered,b.read_definition AS definition,r.physical_target AS target
FROM leased o
JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(o.partition_no,
  CASE WHEN o.observation ~ '^0:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    THEN substring(o.observation FROM 3)::uuid END)
JOIN core.partition p ON p.partition_no=b.partition_no AND p.epoch=b.owner_epoch
WHERE p.write_state='active' AND p.moved_to IS NULL
  AND b.snapshot_kind='pit' AND b.queried=o.observation AND b.state IN ('adopted','aborting','aborted')
  AND b.coverage_publication IS NOT NULL AND b.publication_job IS NULL
  AND b.request_key='pit:'||b.bootstrap::text||':'||b.coverage_publication::text
  AND b.book_request_capture IS NULL AND b.book_withdrawals IS NULL
  AND r.physical_target ~ '(subjects|discovery)-g[1-9][0-9]*$'
  AND regexp_replace(r.physical_target,'(subjects|discovery)-g[1-9][0-9]*$','')=:prefix::text
  AND NOT EXISTS (SELECT FROM search.public_filter_pit_claim c
                  WHERE (c.partition_no,c.bootstrap)=(b.partition_no,b.bootstrap))
  AND NOT EXISTS (SELECT FROM search.public_preparation t
                  WHERE t.partition_no=0 AND t.prefix='close:'||:prefix::text AND t.kind='close'
                    AND t.locator->>'key'=encode(sha256(convert_to(o.queried,'UTF8')),'hex'));
