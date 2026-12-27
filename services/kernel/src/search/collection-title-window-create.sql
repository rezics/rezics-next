-- Use the same slot domain and both unique constraints as a materialized order.
-- A missing window becomes a reservation only at first authorized settlement.
INSERT INTO search.collection_visit
  (partition_no, episode, binding, slot, version, expires_at, complete, checkpoint,
   watermark, title_page, title_locators, result_count, charged_bytes)
SELECT 0, :episode::uuid, :binding::bytea, free.slot, 1,
       clock_timestamp()+CASE WHEN :ready::boolean THEN interval '15 minutes' ELSE interval '5 minutes' END,
       :ready, :after::nullable(text), :watermark::text, :page::bytea, :locators::text,
       :count::integer, octet_length(:locators::text)
FROM (
  SELECT (i + :start::integer) % 256 AS slot
  FROM generate_series(0,255) AS g(i)
  WHERE NOT EXISTS (
    SELECT 1 FROM search.collection_visit v
    WHERE v.partition_no=0 AND v.slot=(i + :start) % 256
  )
  LIMIT 1
) free
WHERE :deadline::timestamptz > clock_timestamp()
ON CONFLICT DO NOTHING;
