UPDATE search.collection_visit
SET lease=:lease::uuid, lease_until=:until::timestamptz
WHERE partition_no=0 AND binding=:binding::bytea AND episode=:episode::uuid
  AND version=:version::text::bigint AND NOT retired AND NOT complete
  AND (lease_until IS NULL OR lease_until <= clock_timestamp())
  AND expires_at > clock_timestamp() AND :until > clock_timestamp();
