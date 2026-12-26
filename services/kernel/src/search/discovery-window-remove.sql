-- Only after the observation has stopped admitting reads and its native
-- leases, PIT locators and execution children have drained. Never remove
-- the original publication or infer closure from a missing observation.
WITH held AS MATERIALIZED (
  SELECT o.observation,b.bootstrap
  FROM search.public_filter_observation o
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
  JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,:bootstrap::uuid)
  JOIN core.partition p ON p.partition_no=b.partition_no AND p.epoch=b.owner_epoch
  WHERE (o.partition_no,o.observation,o.registration)=(0,:observation::text,:registration::text)
    AND p.write_state='active' AND p.moved_to IS NULL
    AND o.state IN ('closed','closing') AND o.consumer_bootstrap=o.observation
    AND o.observation='0:'||b.bootstrap::text AND o.expires_at=:expires_at::bigint
    AND o.queried=:queried::text AND o.covered=:covered::text AND o.window_retry_after IS NOT NULL
    AND o.prepared_build IS NULL AND o.prepared_rows IS NULL
    AND o.stock_rank_execution IS NULL AND o.book_rank_copy_cut IS NULL
    AND r.consumer=:registered::text AND r.physical_target=:target::text
    AND b.snapshot_kind='pit' AND b.queried=o.observation AND b.state IN ('adopted','aborting','aborted')
    AND b.coverage_publication IS NOT NULL AND b.publication_job IS NULL
    AND b.request_key='pit:'||b.bootstrap::text||':'||b.coverage_publication::text
    AND b.book_request_capture IS NULL AND b.book_withdrawals IS NULL
    AND b.consumer=:source::text AND b.read_definition=:definition::uuid
    AND NOT EXISTS (SELECT FROM search.public_filter_pit_claim c
                    WHERE (c.partition_no,c.bootstrap)=(b.partition_no,b.bootstrap))
    AND NOT EXISTS (SELECT FROM semantic.public_filter_projection_replay x
                    WHERE (x.partition_no,x.bootstrap)=(b.partition_no,b.bootstrap))
    AND NOT EXISTS (SELECT FROM search.public_preparation t
                    WHERE t.partition_no=0 AND t.prefix='close:'||:prefix::text AND t.kind='close'
                      AND t.locator->>'key'=encode(sha256(convert_to(o.queried,'UTF8')),'hex'))
  FOR UPDATE OF b,o
), removed AS (
  DELETE FROM search.public_filter_observation o USING held h
  WHERE (o.partition_no,o.observation)=(0,h.observation)
  RETURNING h.bootstrap
)
DELETE FROM semantic.public_filter_bootstrap b USING removed r
WHERE (b.partition_no,b.bootstrap)=(0,r.bootstrap)
RETURNING b.bootstrap;
