-- One commit consumes the lease, checks the predecessor (even for an empty
-- batch), moves the header, appends the witnesses and enrolls EOF custody.
WITH admitted AS MATERIALIZED (
  SELECT :proof::jsonb AS input
  WHERE search.admit_literal_step(:target::text,:incarnation::text,:proof)
), prior AS MATERIALIZED (
  SELECT p.* FROM admitted a JOIN search.public_filter_prepared p
    ON (p.partition_no,p.registration,p.build,p.generation)=(0,a.input->>'registration',a.input->>'build',1)
  WHERE p.literal_rank AND p.state='active' AND p.segment_state='building' AND p.rows=a.input->>'reader'
  FOR UPDATE OF p
), consumed AS (
  DELETE FROM search.public_filter_reference f USING admitted a
  WHERE (f.partition_no,f.observation,f.token)=(0,a.input->>'observation',:token::uuid)
    AND f.expires_at>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
  RETURNING a.input
), created AS (
  INSERT INTO search.public_filter_prepared
    (partition_no,registration,build,generation,rows,segment_state,literal_rank,raw_count,output_count,source_cursor,raw_exhausted)
  SELECT 0,input->>'registration',input->>'build',1,input->>'reader','building',true,
         :total::integer,:total,:successor::text,:eof::boolean
  FROM consumed WHERE :first::boolean
  ON CONFLICT (partition_no,registration,build,generation) DO NOTHING
  RETURNING partition_no,registration,build,generation
), moved AS (
  UPDATE search.public_filter_prepared p SET raw_count=:total,output_count=:total,
    source_cursor=:successor,raw_exhausted=:eof
  FROM prior v,consumed
  WHERE NOT :first AND (p.partition_no,p.registration,p.build,p.generation)=
    (v.partition_no,v.registration,v.build,v.generation)
    AND NOT v.raw_exhausted AND v.raw_count=:base::integer AND p.source_cursor=v.source_cursor
    AND starts_with(v.source_cursor,:predecessor::text)
  RETURNING p.partition_no,p.registration,p.build,p.generation
), advanced AS (
  SELECT * FROM created UNION ALL SELECT * FROM moved
), inserted AS (
  INSERT INTO search.public_filter_preparation_segment
    (partition_no,registration,build,generation,raw_ordinal,output_ordinal,payload,literal_subject,literal_score_key)
  SELECT a.partition_no,a.registration,a.build,a.generation,:base+(e.n-1)::integer,:base+(e.n-1)::integer,
    e.payload,(e.payload#>>'{hit,id}')::uuid,-((e.payload#>>'{hit,sort,0}')::double precision)
  FROM advanced a CROSS JOIN jsonb_array_elements(:entries::jsonb) WITH ORDINALITY AS e(payload,n)
  RETURNING raw_ordinal
), retained AS (
  INSERT INTO search.public_filter_observation
    (partition_no,observation,registration,queried,covered,expires_at,state,prepared_rows,prepared_build,prepared_generation,literal_prefix)
  SELECT a.partition_no,:observation::text,a.registration,:queried::text,c.input->>'covered',:expires::bigint,
    'open',:marker::text,a.build,a.generation,c.input->>'prefix'
  FROM advanced a CROSS JOIN consumed c WHERE :eof
  RETURNING queried
)
SELECT false AS replayed,(SELECT queried FROM retained) AS queried,(SELECT count(*)::integer FROM inserted) AS added
FROM advanced
UNION ALL
-- A lost successful reply already spent its lease. Recover only its exact
-- immediately preceding receipt and original lifetime. Never move twice.
SELECT true,o.queried,0 FROM prior p
LEFT JOIN search.public_filter_observation o
  ON (o.partition_no,o.registration,o.prepared_build,o.prepared_generation)=
     (p.partition_no,p.registration,p.build,p.generation) AND o.state='open'
WHERE (p.source_cursor=:successor OR (starts_with(p.source_cursor,:step::text) AND EXISTS (SELECT FROM consumed)))
  AND p.raw_count=:total AND p.raw_exhausted=:eof
  AND (NOT :eof OR (o.prepared_rows=:marker AND o.expires_at>floor(extract(epoch FROM clock_timestamp())*1000)::bigint));
