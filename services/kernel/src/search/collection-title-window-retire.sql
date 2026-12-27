-- Unlike a materialized visit a title window owns no children.
DELETE FROM search.collection_visit
WHERE partition_no=0 AND binding=:binding::bytea AND episode=:episode::uuid
  AND version=:version::text::bigint AND title_page=:page::bytea AND NOT retired
  AND expires_at>clock_timestamp() AND :deadline::timestamptz>clock_timestamp();
