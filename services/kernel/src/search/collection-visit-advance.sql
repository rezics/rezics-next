-- A coverage-only step releases a build lease without extending idle life.
-- A page still using the same watermark may complete alongside a sibling.
UPDATE search.collection_visit
SET watermark=:watermark::text, lease=NULL, lease_until=NULL,
    version=version+CASE WHEN watermark=:watermark THEN 0 ELSE 1 END,
    expires_at=CASE WHEN :touch::boolean THEN clock_timestamp()+interval '15 minutes' ELSE expires_at END
WHERE partition_no=0 AND episode=:episode::uuid AND binding=:binding::bytea
  AND version=:version::text::bigint AND NOT retired AND expires_at>clock_timestamp()
  AND watermark=:prior::text AND complete=(:lease::nullable(uuid) IS NULL)
  AND lease IS NOT DISTINCT FROM :lease::nullable(uuid) AND (complete OR lease_until>clock_timestamp())
  AND (complete OR NOT :touch) AND :deadline::timestamptz>clock_timestamp();
