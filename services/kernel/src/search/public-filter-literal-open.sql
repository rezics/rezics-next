-- Only the exact, still held materializing PIT may enroll a scored step.
WITH admitted AS MATERIALIZED (
  SELECT :proof::jsonb AS input
  WHERE search.admit_literal_step(:target::text,:incarnation::text,:proof)
), frontier AS MATERIALIZED (
  SELECT a.input->>'observation' AS observation,p.segment_state,p.raw_count,p.output_count,p.source_cursor,
         p.raw_exhausted,p.literal_rank,o.queried
  FROM admitted a
  LEFT JOIN search.public_filter_prepared p ON (p.partition_no,p.registration,p.build,p.generation)=
    (0,a.input->>'registration',a.input->>'build',1)
  LEFT JOIN search.public_filter_observation o
    ON (o.partition_no,o.registration,o.prepared_build,o.prepared_generation)=
       (p.partition_no,p.registration,p.build,p.generation) AND o.state='open'
  WHERE p.build IS NULL OR (p.state='active' AND p.segment_state='building' AND p.literal_rank
    AND p.rows=a.input->>'reader' AND (NOT p.raw_exhausted OR
      (o.covered=a.input->>'covered' AND o.expires_at>floor(extract(epoch FROM clock_timestamp())*1000)::bigint)))
), enrolled AS (
  INSERT INTO search.public_filter_reference(partition_no,observation,token,expires_at)
  SELECT 0,observation,:token::uuid,:expires::bigint FROM frontier
  WHERE :expires>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
  RETURNING observation
)
SELECT f.segment_state,f.raw_count,f.output_count,f.source_cursor,f.raw_exhausted,f.literal_rank,f.queried
FROM frontier f JOIN enrolled USING(observation);
