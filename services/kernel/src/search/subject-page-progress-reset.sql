-- A displaced predecessor cannot clear a newer checkpoint.
UPDATE search.public_filter_observation o SET pending_request=NULL,pending_page=NULL
WHERE (partition_no,observation)=(:home::integer,:observation::text) AND pending_request=:request::text
  AND pending_page=:previous::text
  AND NOT EXISTS (
    SELECT FROM search.public_filter_coverage_page p
    WHERE (p.partition_no,p.observation)=(o.partition_no,o.observation)
      AND p.state IN ('planned','open','sealed')
      AND p.deadline>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
  );
