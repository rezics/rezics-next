-- The input PIT and all execution children have drained. Retire only this
-- serving cut. A new registration intent or original publication survives.
WITH held AS MATERIALIZED (
  SELECT o.observation,o.registration,o.prepared_build,b.bootstrap
  FROM search.public_filter_observation o
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
  LEFT JOIN search.public_filter_prepared p ON (p.partition_no,p.registration,p.build,p.generation)=
    (o.partition_no,o.registration,o.prepared_build,o.prepared_generation)
  JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,:bootstrap::uuid)
  JOIN core.partition h ON h.partition_no=b.partition_no AND h.epoch=b.owner_epoch
  WHERE (o.partition_no,o.observation,o.registration)=(0,:observation::text,:registration::text)
    AND o.literal_prefix=:prefix::text AND o.prepared_build='0:'||b.bootstrap::text AND o.prepared_generation=1
    AND o.state IN ('closing','closed') AND o.window_retry_after IS NOT NULL AND o.expires_at=:expires::bigint
    AND o.queried=:queried::text AND o.covered=:covered::text
    AND ((p.literal_rank AND p.state='erasing' AND p.raw_count=0 AND p.source_cursor IS NULL)
      OR (p.build IS NULL AND b.state='aborted' AND b.queried IS NULL))
    AND r.consumer=:consumer::text AND r.physical_target=:target::text
    AND h.write_state='active' AND h.moved_to IS NULL
    AND b.consumer=:source::text AND b.snapshot_kind='prepared'
    AND b.publication_job IS NULL AND (b.coverage_publication IS NOT NULL OR (
      b.publication_observation IS NULL AND b.publication_execution IS NULL
      AND b.account_after=4096 AND b.coverage_after=4096 AND b.coverage_sealed
      AND b.coverage_generation IS NOT NULL AND b.coverage_root IS NOT NULL))
    AND b.state IN ('begun','adopted','aborting','aborted') AND (b.queried IS NULL OR b.queried=o.observation)
    AND NOT EXISTS (SELECT FROM search.public_filter_observation i WHERE (i.partition_no,i.observation)=
      (0,semantic.public_filter_native_json(o.prepared_rows::jsonb)->>'materializing'))
  FOR UPDATE OF b,o,r FOR SHARE OF h
), removed AS (
  DELETE FROM search.public_filter_observation o USING held h
  WHERE (o.partition_no,o.observation)=(0,h.observation)
  RETURNING h.registration,h.prepared_build,h.bootstrap
), retired AS (
  DELETE FROM search.public_filter_prepared p USING removed d
  WHERE (p.partition_no,p.registration,p.build,p.generation)=(0,d.registration,d.prepared_build,1)
), released AS (
  UPDATE search.public_filter_registration r SET consumer_bootstrap=NULL,consumer_work=NULL
  FROM removed d WHERE (r.partition_no,r.id,r.consumer_bootstrap)=(0,d.registration,d.prepared_build)
)
UPDATE semantic.public_filter_bootstrap b SET state='aborted' FROM removed d
WHERE (b.partition_no,b.bootstrap)=(0,d.bootstrap)
RETURNING b.bootstrap;
