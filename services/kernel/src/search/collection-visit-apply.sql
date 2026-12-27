-- The caller rolls back the whole CAS on a missing or duplicate terminal. Even a zero-row batch must prove the exact live lease.
WITH advanced AS (
  UPDATE search.collection_visit
  SET version=version+1, lease=NULL, lease_until=NULL,
      checkpoint=:next::nullable(text), reader=:reader::nullable(text), watermark=:watermark::text,
      complete=(:next::nullable(text) IS NULL), result_count=result_count+cardinality(:terminals::uuid[]),
      charged_bytes=charged_bytes+:bytes::integer,
      expires_at=CASE WHEN :next::nullable(text) IS NULL THEN clock_timestamp()+interval '15 minutes'
        ELSE least(clock_timestamp()+interval '5 minutes',:expires::nullable(timestamptz)) END
  WHERE partition_no=0 AND episode=:episode::uuid AND binding=:binding::bytea
    AND version=:version::text::bigint AND NOT complete AND NOT retired
    AND lease=:lease::uuid AND lease_until>clock_timestamp() AND expires_at>clock_timestamp()
    AND (reader IS NOT NULL)=:retained::boolean
    AND (:locator::nullable(text) IS NOT NULL OR (reader IS NULL AND :reader::nullable(text) IS NULL))
    AND checkpoint IS NOT DISTINCT FROM :previous::nullable(text)
    AND watermark IS NOT DISTINCT FROM :prior::nullable(text)
  RETURNING partition_no,episode,complete,expires_at
), pinned AS (
  UPDATE search.collection_visit_pit p
  SET due=CASE WHEN a.complete THEN clock_timestamp() ELSE a.expires_at END
  FROM advanced a
  WHERE p.partition_no=0 AND p.episode=a.episode AND p.locator=:locator::nullable(text)
    AND p.ticket IS NULL AND p.due>clock_timestamp() AND :expires::nullable(timestamptz)>clock_timestamp()
    AND (p.opener=:lease OR :retained)
  RETURNING p.episode
), added AS (
  INSERT INTO search.collection_visit_result (partition_no,episode,terminal,original,occurrence,order_key)
  SELECT a.partition_no,a.episode,r.terminal,r.original,r.occurrence,r.key
  FROM advanced a
  CROSS JOIN unnest(:terminals::uuid[],:originals::uuid[],:occurrences::uuid[],:keys::bytea[])
    AS r(terminal,original,occurrence,key)
  ON CONFLICT (partition_no,episode,terminal) DO NOTHING
  RETURNING terminal
)
SELECT episode FROM advanced WHERE (SELECT count(*) FROM added)=cardinality(:terminals::uuid[])
  AND (:locator::nullable(text) IS NULL OR EXISTS (SELECT FROM pinned));
