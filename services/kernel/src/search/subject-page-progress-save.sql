-- Publish or clear an unpublished Subject prefix on the native FINAL transaction.
UPDATE search.public_filter_observation o
SET pending_request=CASE WHEN :progress::nullable(text) IS NULL THEN NULL ELSE :request::text END,
    pending_page=:progress
FROM search.public_filter_execution e
JOIN search.public_filter_coverage_page p ON (p.partition_no,p.id)=(e.partition_no,e.page_id)
WHERE (o.partition_no,o.observation)=(:home::integer,:observation::text) AND o.state='open'
  AND o.consumer_work IS NOT NULL
  AND ((:suggestion::boolean AND o.partition_no=0 AND o.consumer_bootstrap=o.observation
        AND o.prepared_rows IS NULL AND o.stock_rank_execution IS NULL AND o.book_rank_copy_cut IS NULL
        AND o.literal_prefix IS NULL AND o.prepared_build IS NULL AND o.prepared_generation IS NULL)
    OR (NOT :suggestion AND o.literal_prefix IS NOT NULL AND o.prepared_generation=1))
  AND o.expires_at>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
  AND o.pending_page IS NOT DISTINCT FROM :previous::nullable(text)
  AND (o.pending_request IS NULL OR o.pending_request=:request)
  AND (e.partition_no,e.observation,e.id)=(o.partition_no,o.observation,:execution::text) AND e.page_status='complete'
  AND (p.id,p.observation,p.registration,p.tail)=(:page::uuid,o.observation,o.registration,e.id)
  AND p.state='finished' AND p.pending IS NULL AND p.tail_consumed IS NOT NULL
RETURNING o.observation;
