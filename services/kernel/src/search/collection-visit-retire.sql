UPDATE search.collection_visit
SET retired=true, checkpoint=NULL, reader=NULL, watermark=NULL, lease=NULL, lease_until=NULL,
    expires_at=clock_timestamp()
WHERE partition_no=0 AND episode=:episode::uuid AND binding=:binding::bytea
  AND version=:version::text::bigint AND NOT retired AND :deadline::timestamptz>clock_timestamp()
  AND ((:expired::boolean AND expires_at<=clock_timestamp()) OR
       (NOT :expired AND expires_at>clock_timestamp() AND complete=(:lease::nullable(uuid) IS NULL)
        AND lease IS NOT DISTINCT FROM :lease AND (complete OR lease_until>clock_timestamp())));
