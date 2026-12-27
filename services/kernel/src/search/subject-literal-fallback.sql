-- Read a fresh snapshot under the registration lock. A committed first step owns the build.
UPDATE search.public_filter_registration SET consumer_work=:replacement::text
WHERE (partition_no,id)=(:home::integer,:registration::text)
  AND consumer_bootstrap=:build::text AND consumer_work=:work::text AND state='active'
  AND NOT EXISTS (
    SELECT FROM search.public_filter_prepared
    WHERE (partition_no,registration,build,generation)=(:home,:registration,:build,1)
  )
RETURNING id;
