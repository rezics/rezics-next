-- Publish or clear an unpublished title prefix on the native FINAL transaction.
UPDATE search.public_filter_observation o
SET literal_request=CASE WHEN :progress::nullable(text) IS NULL THEN NULL ELSE :request::text END,
    literal_page=:progress
FROM search.public_filter_execution e
JOIN search.public_filter_coverage_page p ON (p.partition_no,p.id)=(e.partition_no,e.page_id)
WHERE (o.partition_no,o.observation)=(0,:observation::text) AND o.state='open'
  AND o.literal_prefix IS NOT NULL AND o.prepared_generation=1 AND o.consumer_work IS NOT NULL
  AND o.expires_at>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
  AND o.literal_page IS NOT DISTINCT FROM :previous::nullable(text)
  AND (o.literal_request IS NULL OR o.literal_request=:request)
  AND (e.partition_no,e.observation,e.id)=(0,o.observation,:execution::text) AND e.page_status='complete'
  AND (p.id,p.observation,p.registration,p.tail)=(:page::uuid,o.observation,o.registration,e.id)
  AND p.state='finished' AND p.pending IS NULL AND p.tail_consumed IS NOT NULL
RETURNING o.observation;
