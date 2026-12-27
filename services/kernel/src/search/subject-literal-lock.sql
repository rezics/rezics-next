SELECT id FROM search.public_filter_registration
WHERE (partition_no,id)=(:home::integer,:registration::text)
  AND consumer_bootstrap=:build::text AND consumer_work=:work::text AND state='active'
FOR UPDATE;
