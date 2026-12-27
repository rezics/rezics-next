UPDATE search.collection_visit
SET version=version+1, watermark=:watermark::text, expires_at=clock_timestamp()+interval '15 minutes'
WHERE partition_no=0 AND binding=:binding::bytea AND episode=:episode::uuid
  AND version=:version::text::bigint AND title_page=:page::bytea AND NOT retired AND complete
  AND expires_at>clock_timestamp() AND :deadline::timestamptz>clock_timestamp();
