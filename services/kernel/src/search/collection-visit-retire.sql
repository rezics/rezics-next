WITH withdrawn AS (
  UPDATE search.collection_visit
  SET retired=true, checkpoint=NULL, reader=NULL, watermark=NULL, lease=NULL, lease_until=NULL,
      expires_at=clock_timestamp()
  WHERE partition_no=0 AND episode=:episode::uuid AND binding=:binding::bytea
    AND version=:version::text::bigint AND NOT retired AND :deadline::timestamptz>clock_timestamp()
    AND ((:expired::boolean AND expires_at<=clock_timestamp()) OR
         (NOT :expired AND expires_at>clock_timestamp() AND complete=(:lease::nullable(uuid) IS NULL)
          AND lease IS NOT DISTINCT FROM :lease::nullable(uuid) AND (complete OR lease_until>clock_timestamp())))
  RETURNING episode
), due AS (
  UPDATE search.collection_visit_pit p SET due=clock_timestamp()
  FROM withdrawn w WHERE p.partition_no=0 AND p.episode=w.episode
    AND p.ticket IS NULL AND p.locator IS NOT NULL
)
SELECT episode FROM withdrawn;
