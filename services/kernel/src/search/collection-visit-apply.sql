-- The caller rolls back the whole CAS on a missing or duplicate terminal. Even a zero-row batch must prove the exact live lease.
WITH advanced AS (
  UPDATE search.collection_visit
  SET version=version+1, lease=NULL, lease_until=NULL,
      checkpoint=:next::nullable(text), reader=:reader::nullable(text), watermark=:watermark::text,
      complete=(:next::nullable(text) IS NULL), result_count=result_count+cardinality(:terminals::uuid[]),
      charged_bytes=charged_bytes+:bytes::integer,
      expires_at=clock_timestamp()+CASE WHEN :next::nullable(text) IS NULL THEN interval '15 minutes' ELSE interval '5 minutes' END
  WHERE partition_no=0 AND episode=:episode::uuid AND binding=:binding::bytea
    AND version=:version::text::bigint AND NOT complete AND NOT retired
    AND lease=:lease::uuid AND lease_until>clock_timestamp() AND expires_at>clock_timestamp()
    AND checkpoint IS NOT DISTINCT FROM :previous::nullable(text)
    AND watermark IS NOT DISTINCT FROM :prior::nullable(text)
  RETURNING partition_no,episode
), added AS (
  INSERT INTO search.collection_visit_result (partition_no,episode,terminal,original,occurrence,order_key)
  SELECT a.partition_no,a.episode,r.terminal,r.original,r.occurrence,r.key
  FROM advanced a
  CROSS JOIN unnest(:terminals::uuid[],:originals::uuid[],:occurrences::uuid[],:keys::bytea[])
    AS r(terminal,original,occurrence,key)
  ON CONFLICT (partition_no,episode,terminal) DO NOTHING
  RETURNING terminal
)
SELECT episode FROM advanced WHERE (SELECT count(*) FROM added)=cardinality(:terminals::uuid[]);
