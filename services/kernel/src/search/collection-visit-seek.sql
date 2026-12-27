-- A single sealed header drives the optional exact anchor and the ordered
-- range under one statement snapshot. Only a valid empty page has a null row.
WITH boundary AS MATERIALIZED (
  SELECT h.partition_no, h.episode, coalesce(a.order_key,''::bytea) AS lower_key,
         coalesce(a.terminal,h.episode) AS lower_id
  FROM search.collection_visit h
  LEFT JOIN search.collection_visit_result a
    ON a.partition_no=h.partition_no AND a.episode=h.episode AND a.terminal=:after::nullable(uuid)
  WHERE h.partition_no=0 AND h.episode=:episode::uuid AND h.binding=:binding::bytea
    AND h.version=:version::text::bigint AND h.complete AND NOT h.retired
    AND h.result_count=:count::integer AND h.watermark=:watermark::text
    AND h.expires_at>clock_timestamp() AND (:after::nullable(uuid) IS NULL OR a.terminal IS NOT NULL)
)
SELECT page.terminal, page.original, page.occurrence, page.order_key AS key
FROM boundary b LEFT JOIN LATERAL (
  SELECT r.terminal, r.original, r.occurrence, r.order_key
  FROM search.collection_visit_result r
  WHERE r.partition_no=b.partition_no AND r.episode=b.episode
    AND (r.order_key,r.terminal)>(b.lower_key,b.lower_id)
  ORDER BY r.order_key,r.terminal LIMIT :limit::integer
) page ON true
ORDER BY page.order_key,page.terminal;
