-- One indexed membership probe per nominated Work, never a second rank traversal.
-- A live seal with no matching Work yields a null hit. A missing seal yields no row.
WITH sealed AS MATERIALIZED (
  SELECT p.partition_no,p.registration,p.build,p.generation,p.raw_count,p.output_count
  FROM search.public_filter_observation o
  JOIN search.public_filter_reference f USING (partition_no,observation)
  JOIN search.public_filter_prepared p ON (p.partition_no,p.registration,p.build,p.generation)=
    (o.partition_no,o.registration,o.prepared_build,o.prepared_generation)
  WHERE (o.partition_no,o.observation)=(0,:observation::text) AND o.queried=:queried::text
    AND p.build=:build::text AND p.generation=1 AND f.token=:token::uuid
    AND o.state='open' AND least(o.expires_at,f.expires_at)>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
    AND p.literal_rank AND p.state='active' AND p.segment_state='complete' AND p.raw_exhausted
  FOR SHARE OF o,f,p
)
SELECT p.raw_count,p.output_count,w.literal_subject,w.literal_score_key,w.payload
FROM sealed p LEFT JOIN LATERAL (
  SELECT hit.*
  FROM unnest(:subjects::uuid[]) AS requested(id)
  CROSS JOIN LATERAL (
    SELECT s.literal_subject,s.literal_score_key,s.payload
    FROM search.public_filter_preparation_segment s
    WHERE (s.partition_no,s.registration,s.build,s.generation)=(p.partition_no,p.registration,p.build,p.generation)
      AND s.literal_subject=requested.id
    LIMIT 1
  ) hit
) w ON true;
