-- The episode changes only when replacing another page or an expired window.
-- A coverage-only advance on the same page never refreshes its idle deadline.
UPDATE search.collection_visit
SET episode=:episode::uuid, version=version+1, title_page=:page::bytea,
    title_locators=:locators::text, result_count=:count::integer, charged_bytes=octet_length(:locators::text),
    checkpoint=:after::nullable(text), watermark=:watermark::text, complete=:ready::boolean,
    expires_at=CASE WHEN :coverage::boolean THEN expires_at
                    WHEN :ready THEN clock_timestamp()+interval '15 minutes'
                    ELSE clock_timestamp()+interval '5 minutes' END
WHERE partition_no=0 AND binding=:binding::bytea AND episode=:previous::uuid
  AND version=:version::text::bigint AND NOT retired AND title_page IS NOT NULL
  AND ((episode=:episode AND title_page=:page AND expires_at>clock_timestamp())
       OR (episode<>:episode AND (title_page<>:page OR expires_at<=clock_timestamp())))
  AND :deadline::timestamptz>clock_timestamp();
