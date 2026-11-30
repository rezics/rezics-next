WITH input AS MATERIALIZED (
  SELECT o.partition_no,o.registration,o.prepared_build AS build,o.prepared_generation AS generation,
    $5::integer AS first_output_ordinal,$6::integer AS window_size
  FROM search.public_filter_observation o
  JOIN search.public_filter_reference f USING (partition_no,observation)
  CROSS JOIN (SELECT $9::bigint AS now_ms) AS clock
  WHERE (o.partition_no,o.observation) = ($1,$2) AND o.prepared_build=$3 AND o.prepared_generation=$4::numeric
    AND o.queried=$7 AND f.token=$8 AND o.state='open' AND o.expires_at>clock.now_ms AND f.expires_at>clock.now_ms
  FOR SHARE OF o,f
), prepared AS MATERIALIZED (
  SELECT p.partition_no,p.registration,p.build,p.generation,p.segment_state,p.raw_count,p.output_count,p.raw_exhausted
  FROM search.public_filter_prepared p JOIN input i
    ON (p.partition_no,p.registration,p.build,p.generation)=
       (i.partition_no,i.registration,i.build,i.generation)
), output_window AS (
  SELECT s.raw_ordinal,s.output_ordinal,s.payload
  FROM search.public_filter_preparation_segment s JOIN input i
    ON (s.partition_no,s.registration,s.build,s.generation)=
       (i.partition_no,i.registration,i.build,i.generation)
  WHERE s.output_ordinal >= i.first_output_ordinal
  ORDER BY s.output_ordinal
  LIMIT (SELECT window_size FROM input)
)
SELECT p.segment_state,p.raw_count,p.output_count,p.raw_exhausted,
  w.raw_ordinal,w.output_ordinal,w.payload
FROM prepared p LEFT JOIN output_window w ON true
ORDER BY w.output_ordinal NULLS FIRST;
