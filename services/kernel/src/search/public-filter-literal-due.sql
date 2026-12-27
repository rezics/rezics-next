-- The EOF transaction creates this independent expiry route. A worker can
-- die before transferring the prepared observation or closing its input PIT.
WITH due AS MATERIALIZED (
  SELECT partition_no,observation
  FROM search.public_filter_observation
  WHERE literal_prefix=:prefix::text AND greatest(expires_at,window_retry_after)<=:now_ms::bigint
  ORDER BY greatest(expires_at,window_retry_after),observation
  LIMIT 4 FOR UPDATE SKIP LOCKED
), leased AS (
  UPDATE search.public_filter_observation o SET window_retry_after=:retry_ms::bigint,
    state=CASE WHEN o.state='closed' THEN 'closed' ELSE 'closing' END
  FROM due d WHERE (o.partition_no,o.observation)=(d.partition_no,d.observation)
  RETURNING o.partition_no,o.registration,o.observation,o.prepared_build,o.queried,o.covered,
    o.expires_at,semantic.public_filter_native_json(o.prepared_rows::jsonb) AS marker
)
SELECT o.registration,o.observation,o.prepared_build,o.queried,o.covered,o.expires_at::text AS expires_at,
       o.marker->>'reader' AS reader,i.observation AS original,i.queried AS input_query,
       i.covered AS input_cut,i.expires_at::text AS input_expiry
FROM leased o LEFT JOIN search.public_filter_observation i
  ON (i.partition_no,i.observation)=(0,o.marker->>'materializing')
WHERE o.partition_no=0 AND o.marker->>'storage'='literal-v1' AND o.marker->>'build'=o.prepared_build
  AND (i.observation IS NULL OR (i.registration=o.registration AND i.prepared_build IS NULL
    AND i.stock_rank_execution IS NULL AND i.book_rank_copy_cut IS NULL));
