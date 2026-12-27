-- The repair job is only a locator. Never turn an expired wake-up into a fresh capture.
-- A terminal append has its own indexed prepared observation, even before adoption.
SELECT r.id, r.consumer_work
FROM search.public_filter_registration r
LEFT JOIN search.public_filter_prepared p ON (p.partition_no,p.registration,p.build,p.generation)=
  (r.partition_no,r.id,r.consumer_bootstrap,1)
WHERE (r.partition_no,r.consumer_bootstrap)=(0,:build::text) AND r.state='active'
  AND r.physical_target=:target::text AND r.consumer=:consumer::text AND r.consumer_work IS NOT NULL
  AND (p.build IS NULL OR (p.literal_rank AND NOT p.raw_exhausted));
