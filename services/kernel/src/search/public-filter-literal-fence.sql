-- One expiry unit takes the same observation barrier and retires the
-- prepared header, leaving the ordinary lease and child checks in custody.
WITH fenced AS (
  UPDATE search.public_filter_observation o
     SET state=CASE WHEN o.state='closed' THEN 'closed' ELSE 'closing' END
  WHERE (o.partition_no,o.observation,o.registration)=(0,:observation::text,:registration::text)
    AND o.queried=:queried::text AND o.expires_at=:expires::bigint
    AND o.expires_at<=floor(extract(epoch FROM clock_timestamp())*1000)::bigint
    AND o.covered=:covered::text AND o.stock_rank_execution IS NULL AND o.book_rank_copy_cut IS NULL
    AND ((:original::boolean AND o.prepared_build IS NULL AND o.literal_prefix IS NULL)
      OR (NOT :original AND o.prepared_build=:build::text AND o.prepared_generation=1
        AND o.literal_prefix=:prefix::text AND o.window_retry_after IS NOT NULL))
  RETURNING partition_no,registration,prepared_build,prepared_generation
), retired AS (
  UPDATE search.public_filter_prepared p SET state='erasing',segment_state='erasing'
  FROM fenced f
  WHERE (p.partition_no,p.registration,p.build,p.generation)=
    (f.partition_no,f.registration,f.prepared_build,f.prepared_generation)
    AND p.literal_rank AND p.state='active'
)
SELECT registration FROM fenced;
