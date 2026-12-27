-- The bootstrap identifies the build. The EOF append assigned a different
-- observation. Only the completed transfer can own both sides of this pointer.
SELECT r.definition,o.queried,o.covered,o.expires_at,b.source_cursor
FROM search.public_filter_observation o
JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
JOIN search.public_filter_prepared b ON (b.partition_no,b.registration,b.build,b.generation)=
  (o.partition_no,o.registration,o.prepared_build,o.prepared_generation)
WHERE (o.partition_no,o.observation)=(0,:observation::text) AND o.queried=:queried::text
  AND o.state='open' AND o.expires_at>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
  AND o.covered=:covered::text AND o.consumer_bootstrap=:build::text AND o.consumer_work IS NOT NULL
  AND r.id=:registration::text AND r.consumer_bootstrap=:build::text AND r.consumer_work IS NULL
  AND r.state='active' AND r.physical_target=:target::text AND r.consumer=:consumer::text
  AND t.incarnation=:incarnation::text
  AND b.build=:build::text AND b.generation=1 AND b.literal_rank AND b.population_job IS NULL
  AND b.state='active' AND b.segment_state='complete' AND b.raw_exhausted;
